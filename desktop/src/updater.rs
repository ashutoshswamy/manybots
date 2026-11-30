//! Self-update. The latest build is served as static files (GitHub release assets, or the relay's /downloads) (see scripts/package-mac.sh and package-linux.sh):
//! a manifest {version, sha256, file} (`latest.json` on macOS, `latest-linux-<arch>.json` on Linux) and the archive it names. When the version is newer than this one the
//! archive is downloaded, checked against the sha256 and unpacked next to the user's data; the app then offers to restart.
//! Restarting swaps the app in place (the .app on macOS, the single binary on Linux) from a tiny shell script that waits for this process to exit.
//! The checksum comes from the same relay as the zip, so it guards against a damaged download, not a hostile relay.
use serde::Deserialize;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const RECHECK: Duration = Duration::from_secs(6 * 3600);

#[derive(Deserialize)]
struct Latest { version: String, sha256: String, file: Option<String>, sig: Option<String> }

/// Release signing key (ed25519). The private half lives only in the release pipeline (scripts/sign-release.mjs),
/// so a hostile relay or release page cannot produce an update this app will install.
const RELEASE_KEY: &str = "7c97a7c928b4bfa7d860b3bba99aed3204adfd18c8b83a885cdd358405b625f9";

fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 || !s.is_ascii() { return None; }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}

/// Does `sig` (hex) sign "<version>\n<sha256>" under `key` (hex)?
fn signed(key: &str, version: &str, sha256: &str, sig: Option<&str>) -> bool {
    let (Some(key), Some(sig)) = (unhex(key), sig.and_then(unhex)) else { return false };
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, key).verify(format!("{version}\n{sha256}").as_bytes(), &sig).is_ok()
}

/// A new build, downloaded, verified and unpacked, waiting for a restart.
pub struct Staged { pub version: String, new_app: PathBuf }

fn parts(v: &str) -> Vec<u64> { v.trim_start_matches('v').split('.').map(|p| p.parse().unwrap_or(0)).collect() }

/// Is `a` a later release than `b`? Dotted numbers, so 0.10.0 beats 0.9.0.
fn newer(a: &str, b: &str) -> bool { parts(a) > parts(b) }

/// What gets replaced: the .app on macOS, the executable itself on Linux. None when started some other way
/// (cargo run, a debug build), where there is nothing to replace.
fn bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    if cfg!(target_os = "macos") { exe.ancestors().nth(3).filter(|p| p.extension().is_some_and(|e| e == "app")).map(PathBuf::from) }
    else if cfg!(target_os = "linux") && !cfg!(debug_assertions) { Some(exe) }
    else { None }
}

/// Manifest and archive names for this platform.
fn names() -> (String, &'static str) {
    if cfg!(target_os = "macos") { ("latest.json".into(), "manybots-macos-arm64.zip") }
    else { (format!("latest-linux-{}.json", std::env::consts::ARCH), "") }
}

fn work_dir() -> PathBuf { crate::history::dir().join("update") }

/// Look for a newer build and stage it. Ok(None) means up to date, or not running from an app bundle.
pub async fn check(server: &str) -> Result<Option<Staged>, String> {
    if bundle().is_none() { return Ok(None); }
    // Release builds read GitHub's latest release (MANYBOTS_REPO is set by the release workflow); others read the relay.
    let base = match option_env!("MANYBOTS_REPO") {
        Some(repo) => format!("https://github.com/{repo}/releases/latest/download"),
        None => {
            // The checksum comes from the same place as the archive, so over plain http anyone on the path could swap both.
            let local = server.starts_with("http://localhost") || server.starts_with("http://127.0.0.1");
            if !server.starts_with("https://") && !local { return Err("updates are only fetched over https".into()); }
            format!("{}/downloads", server.trim_end_matches('/'))
        }
    };
    let http = reqwest::Client::builder().timeout(Duration::from_secs(300)).build().map_err(|e| e.to_string())?;
    let latest: Latest = http.get(format!("{base}/{}", names().0)).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?
        .json().await.map_err(|e| e.to_string())?;
    if !newer(&latest.version, VERSION) { return Ok(None); }
    if !signed(RELEASE_KEY, &latest.version, latest.sha256.trim(), latest.sig.as_deref()) { return Err("the update is not signed by manybots".into()); }
    let file = latest.file.unwrap_or_else(|| names().1.into());
    if file.is_empty() { return Err("the update manifest names no file".into()); }
    if file.contains('/') || file.contains("..") { return Err("the update manifest names a bad file".into()); }

    let (dir, zip) = (work_dir(), work_dir().join("download"));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("new")).map_err(|e| e.to_string())?;
    let bytes = http.get(format!("{base}/{file}")).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?
        .bytes().await.map_err(|e| e.to_string())?;
    std::fs::write(&zip, &bytes).map_err(|e| e.to_string())?;
    let (tool, flags): (&str, &[&str]) = if cfg!(target_os = "macos") { ("shasum", &["-a", "256"]) } else { ("sha256sum", &[]) };
    let sum = tokio::process::Command::new(tool).args(flags).arg(&zip).output().await.map_err(|e| e.to_string())?;
    if String::from_utf8_lossy(&sum.stdout).split_whitespace().next() != Some(latest.sha256.trim()) {
        let _ = std::fs::remove_dir_all(&dir);
        return Err("the downloaded update did not match its checksum".into());
    }
    let mut unpack = tokio::process::Command::new(if cfg!(target_os = "macos") { "ditto" } else { "tar" });
    if cfg!(target_os = "macos") { unpack.args(["-x", "-k"]).arg(&zip).arg(dir.join("new")); } else { unpack.arg("-xzf").arg(&zip).arg("-C").arg(dir.join("new")); }
    let unpacked = unpack.status().await.map_err(|e| e.to_string())?;
    let new_app = dir.join(if cfg!(target_os = "macos") { "new/manybots.app" } else { "new/manybots" });
    let _ = std::fs::remove_file(&zip);
    let exe = if cfg!(target_os = "macos") { new_app.join("Contents/MacOS/manybots") } else { new_app.clone() };
    if !unpacked.success() || !exe.is_file() { return Err("the update could not be unpacked".into()); }
    Ok(Some(Staged { version: latest.version, new_app }))
}

/// Swap the staged build in and reopen it. The caller quits right after, which lets the script go ahead.
pub fn apply(s: &Staged) -> Result<(), String> {
    let old = bundle().ok_or("not running from an app bundle")?;
    let launch = if cfg!(target_os = "macos") { r#"open "$2""# } else { r#"nohup "$2" >/dev/null 2>&1 &"# };
    let writable = old.parent().is_some_and(|p| { let t = p.join(".manybots-write-test"); let ok = std::fs::write(&t, "").is_ok(); let _ = std::fs::remove_file(&t); ok });
    if !writable { return Err("manybots cannot replace itself here. Move it to a folder you can write to and try again.".into()); }
    std::process::Command::new("sh")
        .args(["-c", &format!(r#"while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; rm -rf "$2" && mv "$3" "$2"; {launch}"#), "sh"])
        .arg(std::process::id().to_string()).arg(&old).arg(&s.new_app)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::newer;

    #[test]
    fn accepts_only_signed_manifests() {
        use super::signed;
        let key = super::RELEASE_KEY;
        // produced by scripts/sign-release.mjs with the real release key
        let sig = "507e050ee56a880d3a7c433dd81cc3fca53b46a922a8078287ced5c5c8f0815c1929dcf835216af6525c36c029483421f213c1d9ef239b39f67ba9b3371d7209";
        assert!(signed(key, "0.2.0", "abc", Some(sig)));
        assert!(!signed(key, "0.2.1", "abc", Some(sig)) && !signed(key, "0.2.0", "abd", Some(sig)));
        assert!(!signed(key, "0.2.0", "abc", None) && !signed(key, "0.2.0", "abc", Some("zz")));
    }

    #[test]
    fn versions_compare_as_numbers() {
        assert!(newer("0.10.0", "0.9.0") && newer("v1.0.0", "0.9.9") && newer("0.1.1", "0.1"));
        assert!(!newer("0.1.0", "0.1.0") && !newer("0.1.0", "0.2.0"));
    }
}
