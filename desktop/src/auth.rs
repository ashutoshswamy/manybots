use serde::{Deserialize, Serialize};

/// Who is signed in on this machine, and to which relay. Stored in ~/.manybots/account.json.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Account {
    pub server: String,
    pub token: String,
    pub name: String,
    pub email: Option<String>,
    #[serde(default)]
    pub image: Option<String>, // the Clerk profile picture
}

fn file() -> std::path::PathBuf { crate::history::dir().join("account.json") }

pub fn load() -> Option<Account> {
    std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str(&t).ok())
}

pub fn save(a: &Account) {
    let path = file();
    if let Ok(t) = serde_json::to_string(a) {
        // Created owner-only, so the token is never readable by others, not even briefly.
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create(true).truncate(true);
        #[cfg(unix)]
        { use std::os::unix::fs::OpenOptionsExt; o.mode(0o600); }
        if let Ok(mut f) = o.open(&path) { let _ = std::io::Write::write_all(&mut f, t.as_bytes()); }
        #[cfg(unix)]
        { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)); }
    }
}

pub fn clear() { let _ = std::fs::remove_file(file()); let _ = std::fs::remove_file(avatar_file()); }

fn avatar_file() -> std::path::PathBuf { crate::history::dir().join("avatar") }

/// The saved profile picture, if there is one in a format we can draw.
pub fn avatar() -> Option<std::sync::Arc<gpui::Image>> {
    image(std::fs::read(avatar_file()).ok()?)
}

fn image(b: Vec<u8>) -> Option<std::sync::Arc<gpui::Image>> {
    use gpui::ImageFormat as F;
    let format = if b.starts_with(&[0x89, b'P', b'N', b'G']) { F::Png } else if b.starts_with(&[0xff, 0xd8]) { F::Jpeg }
        else if b.len() > 12 && &b[8..12] == b"WEBP" { F::Webp } else if b.starts_with(b"GIF8") { F::Gif } else { return None };
    Some(std::sync::Arc::new(gpui::Image::from_bytes(format, b)))
}

pub async fn member_avatar(url: &str) -> Option<std::sync::Arc<gpui::Image>> {
    let url = reqwest::Url::parse(url).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("img.clerk.com") || url.port().is_some() { return None; }
    let client = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).build().ok()?;
    let mut response = client.get(url).timeout(std::time::Duration::from_secs(8)).send().await.ok()?.error_for_status().ok()?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > 2_000_000 { return None; }
        bytes.extend_from_slice(&chunk);
    }
    image(bytes)
}

/// `manybots://auth?code=XYZ` -> XYZ. Also accepts the bare code.
pub fn code_of(input: &str) -> Option<String> {
    let t = input.trim();
    if let Some(rest) = t.strip_prefix("manybots://auth") {
        return rest.split(['?', '&']).find_map(|p| p.strip_prefix("code=")).map(String::from).filter(|c| !c.is_empty());
    }
    (!t.is_empty() && !t.contains(['/', ':', ' '])).then(|| t.to_string())
}

/// Sign-in handoff over loopback (RFC 8252). The relay's page sends the browser to http://127.0.0.1:<port>/callback
/// with the one-time code and our secret `state`. Works without the app being bundled or registered for a URL scheme.
pub struct Handoff { pub port: u16, pub state: String, pub listener: tokio::net::TcpListener }

pub async fn listen() -> std::io::Result<Handoff> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await?; // loopback only: nothing else on the network can reach it
    let mut raw = [0u8; 18];
    getrandom::fill(&mut raw).map_err(|e| std::io::Error::other(e.to_string()))?;
    let state: String = raw.iter().map(|b| format!("{b:02x}")).collect();
    Ok(Handoff { port: listener.local_addr()?.port(), state, listener })
}

fn query_param(target: &str, key: &str) -> Option<String> {
    target.split_once('?')?.1.split('&').find_map(|p| p.strip_prefix(key)?.strip_prefix('=')).map(String::from)
}

/// Waits for the browser to arrive with the right `state`, then sends it back to the relay's confirmation page.
/// Anything else (a wrong state, other paths, junk) is refused and the wait goes on. Gives up after `limit`.
pub async fn wait_for_code(h: Handoff, back_to: &str, limit: std::time::Duration) -> Option<String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let back = back_to.trim().trim_end_matches('/').to_string();
    let serve = async {
        loop {
            let Ok((mut sock, _)) = h.listener.accept().await else { continue };
            let mut buf = vec![0u8; 4096];
            let n = tokio::time::timeout(std::time::Duration::from_secs(3), sock.read(&mut buf)).await.ok().and_then(|r| r.ok()).unwrap_or(0);
            let head = String::from_utf8_lossy(&buf[..n]).to_string();
            let target = head.lines().next().and_then(|l| l.strip_prefix("GET ")).and_then(|l| l.split(' ').next()).unwrap_or("");
            let good = target.starts_with("/callback?") && query_param(target, "state").as_deref() == Some(h.state.as_str());
            let code = query_param(target, "code").filter(|c| !c.is_empty() && c.len() <= 64 && good && c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
            let reply = match &code {
                Some(c) => format!("HTTP/1.1 302 Found\r\nLocation: {back}/auth/desktop?connected={c}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"),
                None => "HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
            };
            let _ = sock.write_all(reply.as_bytes()).await;
            let _ = sock.shutdown().await;
            if code.is_some() { return code; }
        }
    };
    tokio::time::timeout(limit, serve).await.ok().flatten()
}

/// Shown in the web account page's device list, so a person can tell which computer to sign out.
fn device_name() -> String {
    let host = std::env::var("HOSTNAME").or_else(|_| std::env::var("COMPUTERNAME")).unwrap_or_default();
    if host.is_empty() { format!("{} computer", std::env::consts::OS) } else { host }
}

pub async fn exchange(server: &str, code: &str) -> Result<Account, String> {
    #[derive(Deserialize)]
    struct R { token: String, name: String, email: Option<String>, image: Option<String> }
    let server = server.trim().trim_end_matches('/').to_string();
    let r = reqwest::Client::new().post(format!("{server}/api/auth/exchange"))
        .json(&serde_json::json!({ "code": code, "device": device_name() })).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() { return Err(r.text().await.unwrap_or_default()); }
    let r: R = r.json().await.map_err(|e| e.to_string())?;
    // Keep the profile picture on disk so the app can draw it without a network call. Failing to get it is not an error.
    let _ = std::fs::remove_file(avatar_file());
    if let Some(url) = &r.image {
        if let Ok(resp) = reqwest::Client::new().get(url).timeout(std::time::Duration::from_secs(8)).send().await {
            if let Ok(bytes) = resp.bytes().await { if bytes.len() < 2_000_000 { let _ = std::fs::write(avatar_file(), &bytes); } }
        }
    }
    Ok(Account { server, token: r.token, name: r.name, email: r.email, image: r.image })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    async fn get(port: u16, target: &str) -> String {
        let mut c = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        c.write_all(format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").as_bytes()).await.unwrap();
        let mut out = String::new();
        c.read_to_string(&mut out).await.unwrap();
        out
    }

    #[tokio::test]
    async fn handoff_ignores_strangers_and_takes_the_real_callback_once() {
        let h = listen().await.unwrap();
        let (port, state) = (h.port, h.state.clone());
        assert_eq!(state.len(), 36);
        let waiter = tokio::spawn(wait_for_code(h, "https://relay.example/", std::time::Duration::from_secs(10)));

        // a website guessing at the port, with no state or the wrong one
        assert!(get(port, "/callback?code=EVIL").await.starts_with("HTTP/1.1 400"));
        assert!(get(port, "/callback?code=EVIL&state=wrong").await.starts_with("HTTP/1.1 400"));
        assert!(get(port, &format!("/other?code=EVIL&state={state}")).await.starts_with("HTTP/1.1 400"));
        assert!(get(port, &format!("/callback?code=&state={state}")).await.starts_with("HTTP/1.1 400"));
        assert!(!waiter.is_finished(), "still waiting after the bad requests");

        // the page's real button
        let ok = get(port, &format!("/callback?code=GOOD_code-1&state={state}")).await;
        assert!(ok.starts_with("HTTP/1.1 302"), "{ok}");
        assert!(ok.contains("Location: https://relay.example/auth/desktop?connected=GOOD_code-1"), "{ok}");
        assert_eq!(waiter.await.unwrap(), Some("GOOD_code-1".to_string()));
    }

    #[tokio::test]
    async fn handoff_gives_up_when_nobody_comes() {
        let h = listen().await.unwrap();
        assert_eq!(wait_for_code(h, "https://relay.example", std::time::Duration::from_millis(200)).await, None);
    }


    #[test]
    fn codes_come_from_deep_links_or_paste() {
        assert_eq!(code_of("manybots://auth?code=AbC_123-x"), Some("AbC_123-x".into()));
        assert_eq!(code_of("manybots://auth?state=1&code=AbC"), Some("AbC".into()));
        assert_eq!(code_of("  AbC_123-x \n"), Some("AbC_123-x".into()));
        assert_eq!(code_of("manybots://auth"), None);
        assert_eq!(code_of("manybots://join/xyz.abc"), None);
        assert_eq!(code_of("https://example.com/x"), None);
        assert_eq!(code_of(""), None);
    }
}
