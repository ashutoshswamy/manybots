//! A small git panel: branch, status, commit and push, run with the system git in the working folder.
use std::path::Path;
use std::process::Command;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Status {
    pub branch: String,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub files: Vec<(String, String)>, // two-letter status code, path
}

fn git(dir: &Path, args: &[&str]) -> Result<String, String> {
    let out = Command::new("git").args(args).current_dir(dir).env("GIT_TERMINAL_PROMPT", "0").output()
        .map_err(|e| format!("could not run git: {e}"))?;
    let text = |b: &[u8]| String::from_utf8_lossy(b).trim().to_string();
    if out.status.success() { Ok(text(&out.stdout)) } else {
        let err = text(&out.stderr);
        Err(if err.is_empty() { text(&out.stdout) } else { err })
    }
}

pub fn parse(porcelain: &str) -> Status {
    let mut st = Status::default();
    for l in porcelain.lines() {
        if let Some(h) = l.strip_prefix("## ") {
            let (names, tail) = h.split_once(" [").map(|(a, b)| (a, b.trim_end_matches(']'))).unwrap_or((h, ""));
            let (branch, up) = names.split_once("...").map(|(a, b)| (a, Some(b.to_string()))).unwrap_or((names, None));
            st.branch = branch.strip_prefix("No commits yet on ").unwrap_or(branch).to_string();
            st.upstream = up;
            for part in tail.split(", ") {
                if let Some(n) = part.strip_prefix("ahead ") { st.ahead = n.parse().unwrap_or(0); }
                if let Some(n) = part.strip_prefix("behind ") { st.behind = n.parse().unwrap_or(0); }
            }
        } else if l.len() > 3 {
            st.files.push((l[..2].trim().replace(' ', ""), l[3..].trim_matches('"').to_string()));
        }
    }
    st
}

pub fn status(dir: &Path) -> Result<Status, String> {
    git(dir, &["status", "--porcelain=v1", "-b"]).map(|t| parse(&t))
}

/// Stage everything and commit. Returns the fresh status.
pub fn commit(dir: &Path, message: &str) -> Result<Status, String> {
    if message.trim().is_empty() { return Err("write a commit message first".into()); }
    git(dir, &["add", "-A"])?;
    git(dir, &["commit", "-m", message.trim()])?;
    status(dir)
}

/// Push the current branch, setting its upstream on the first push.
pub fn push(dir: &Path) -> Result<Status, String> {
    let st = status(dir)?;
    if st.upstream.is_some() { git(dir, &["push"])?; } else { git(dir, &["push", "-u", "origin", &st.branch])?; }
    status(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_branch_counts_and_files() {
        let s = parse("## main...origin/main [ahead 2, behind 1]\n M src/a.rs\n?? new.txt\nA  b.rs\n");
        assert_eq!((s.branch.as_str(), s.upstream.as_deref(), s.ahead, s.behind), ("main", Some("origin/main"), 2, 1));
        assert_eq!(s.files, vec![("M".into(), "src/a.rs".into()), ("??".into(), "new.txt".into()), ("A".into(), "b.rs".into())]);
        assert_eq!(parse("## dev\n").upstream, None);
        assert_eq!(parse("## No commits yet on main\n").branch, "main");
    }

    #[test]
    fn commits_in_a_real_repo() {
        let dir = std::env::temp_dir().join(format!("mb-git-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        git(&dir, &["init", "-q", "-b", "main"]).unwrap();
        git(&dir, &["config", "user.email", "t@t"]).unwrap();
        git(&dir, &["config", "user.name", "t"]).unwrap();
        std::fs::write(dir.join("f.txt"), "x").unwrap();
        assert_eq!(status(&dir).unwrap().files.len(), 1);
        assert!(commit(&dir, " ").is_err());
        let st = commit(&dir, "first").unwrap();
        assert!(st.files.is_empty() && st.branch == "main");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
