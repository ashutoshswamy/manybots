use crate::api::Joined;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// One past session, kept locally so it can be reopened while it is still alive on the relay.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Entry {
    pub server: String,
    pub joined: JoinedSer,
    pub name: String,
    pub title: String,
    pub ts: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct JoinedSer { pub id: String, pub mid: String, pub role: String, pub agent: String, pub mode: String, pub token: String }

impl From<&Joined> for JoinedSer {
    fn from(j: &Joined) -> Self {
        Self { id: j.id.clone(), mid: j.mid.clone(), role: j.role.clone(), agent: j.agent.clone(), mode: j.mode.clone(), token: j.token.clone() }
    }
}
impl From<&JoinedSer> for Joined {
    fn from(j: &JoinedSer) -> Self {
        Self { id: j.id.clone(), mid: j.mid.clone(), role: j.role.clone(), agent: j.agent.clone(), mode: j.mode.clone(), token: j.token.clone() }
    }
}

/// ~/.manybots, created on demand.
pub fn dir() -> PathBuf {
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
    let d = home.join(".manybots");
    let _ = std::fs::create_dir_all(&d);
    d
}

/// Deletes what manybots keeps on this machine: session list, usage, settings and the scratch folders sessions without a
/// chosen folder work in. The sign-in (account.json and the profile picture) stays, so clearing data never logs anyone out.
/// The folders sessions without a chosen folder work in. The folders people chose themselves are never touched.
pub fn wipe() {
    if let Ok(rd) = std::fs::read_dir(dir()) {
        for e in rd.flatten() {
            let p = e.path();
            if matches!(p.file_name().and_then(|n| n.to_str()), Some("account.json" | "avatar")) { continue; }
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
        }
    }
    let _ = std::fs::remove_dir_all(std::env::temp_dir().join("manybots"));
}

fn file() -> PathBuf { dir().join("history.json") }

pub fn load() -> Vec<Entry> {
    std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(all: &[Entry]) {
    if let Ok(t) = serde_json::to_string_pretty(all) { let _ = std::fs::write(file(), t); }
}

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn upsert(all: &mut Vec<Entry>, e: Entry) {
    all.retain(|x| x.joined.id != e.joined.id);
    all.insert(0, e);
    all.truncate(30);
    save(all);
}

pub fn set_title(all: &mut [Entry], sid: &str, title: &str) {
    if let Some(e) = all.iter_mut().find(|e| e.joined.id == sid) {
        if e.title.is_empty() { e.title = title.chars().take(60).collect(); save(all); }
    }
}

pub fn remove(all: &mut Vec<Entry>, sid: &str) {
    all.retain(|e| e.joined.id != sid);
    save(all);
}

pub fn ago(ts: u64) -> String {
    let s = now().saturating_sub(ts) / 1000;
    match s { 0..=59 => "just now".into(), 60..=3599 => format!("{}m ago", s / 60), 3600..=86399 => format!("{}h ago", s / 3600), _ => format!("{}d ago", s / 86400) }
}
