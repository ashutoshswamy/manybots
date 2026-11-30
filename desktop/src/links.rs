//! Web addresses and file paths in the chat are clickable. A click is queued here and the window acts on it:
//! addresses open in the built-in browser, files open in the terminal.
use std::ops::Range;
use std::sync::OnceLock;

#[derive(Clone, Debug, PartialEq)]
pub enum Target { Url(String), Path(String) }

static TX: OnceLock<async_channel::Sender<Target>> = OnceLock::new();

/// The window calls this once and listens for clicks.
pub fn channel() -> async_channel::Receiver<Target> {
    let (tx, rx) = async_channel::unbounded();
    let _ = TX.set(tx);
    rx
}

pub fn open(t: Target) { if let Some(tx) = TX.get() { let _ = tx.try_send(t); } }

/// A markdown link target is a URL, or a path when it is not one.
pub fn target_of(href: &str) -> Target {
    if href.starts_with("http://") || href.starts_with("https://") { Target::Url(href.to_string()) } else { Target::Path(href.to_string()) }
}

/// "src/main.rs:42:7" is the file src/main.rs.
pub fn strip_line(p: &str) -> &str {
    let mut t = p;
    for _ in 0..2 {
        match t.rsplit_once(':') { Some((a, n)) if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) => t = a, _ => break }
    }
    t
}

fn looks_like_path(t: &str) -> bool {
    let t = strip_line(t);
    if t.len() < 3 || t.contains("://") || t.contains(['<', '>', '*', '?', '|', '\\', '=']) { return false; }
    let rooted = t.starts_with("~/") || t.starts_with("./") || t.starts_with("../") || t.starts_with('/');
    let name = t.rsplit('/').next().unwrap_or("");
    let ext = name.rsplit_once('.').map(|(stem, e)| (!stem.is_empty(), e));
    let has_ext = matches!(ext, Some((true, e)) if (1..=8).contains(&e.len()) && e.bytes().all(|b| b.is_ascii_alphanumeric()));
    let has_dir = t.trim_start_matches('/').contains('/');
    (rooted && (has_dir || has_ext)) || (has_dir && has_ext)
}

/// Clickable pieces of a line of text: http(s) addresses and file paths.
pub fn scan(text: &str) -> Vec<(Range<usize>, Target)> {
    let mut out = vec![];
    let mut pos = 0;
    for word in text.split_inclusive(char::is_whitespace) {
        let start = pos;
        pos += word.len();
        let lead = word.len() - word.trim_start_matches(['(', '[', '{', '<', '"', '\'', '`']).len();
        let body = word[lead..].trim_end_matches(|c: char| c.is_whitespace() || matches!(c, '.' | ',' | ';' | ')' | ']' | '}' | '>' | '"' | '\'' | '`' | '!' | '?'));
        let body = if body.starts_with("http") { body } else { body.trim_end_matches(':') };
        if body.is_empty() { continue; }
        let range = start + lead..start + lead + body.len();
        if body.starts_with("http://") || body.starts_with("https://") { out.push((range, Target::Url(body.to_string()))); }
        else if looks_like_path(body) { out.push((range, Target::Path(strip_line(body).to_string()))); }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(s: &str) -> Vec<(&str, Target)> { scan(s).into_iter().map(|(r, t)| (&s[r], t)).collect() }

    #[test]
    fn finds_urls_and_paths_but_not_prose() {
        assert_eq!(found("see https://example.com/a?b=1, then"), vec![("https://example.com/a?b=1", Target::Url("https://example.com/a?b=1".into()))]);
        assert_eq!(found("edited (src/main.rs:42)."), vec![("src/main.rs:42", Target::Path("src/main.rs".into()))]);
        assert_eq!(found("open ~/notes/todo and ./run.sh"), vec![("~/notes/todo", Target::Path("~/notes/todo".into())), ("./run.sh", Target::Path("./run.sh".into()))]);
        assert!(found("use /clear and/or v1.2 or e.g. this").is_empty());
        assert!(found("a=b/c.d x<y.z>").is_empty());
    }
}
