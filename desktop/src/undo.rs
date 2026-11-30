//! What each run changed, and the way back. Kept in memory on the machine that ran the agent:
//! rejecting a file or undoing a run puts the text back as it was before the prompt.
use crate::api::FileChange;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, OnceLock};

struct Run { cwd: PathBuf, files: HashMap<String, Option<String>> } // None = the run created the file

fn store() -> &'static Mutex<HashMap<String, Vec<Run>>> {
    static S: OnceLock<Mutex<HashMap<String, Vec<Run>>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Remember how to undo a finished run. Files whose old text was too big to snapshot cannot be restored and are skipped.
pub fn record(sid: &str, cwd: &Path, changes: &[FileChange], before: &HashMap<String, String>) {
    let files: HashMap<String, Option<String>> = changes.iter().filter_map(|c| match c.kind.as_str() {
        "created" => Some((c.path.clone(), None)),
        _ => before.get(&c.path).map(|t| (c.path.clone(), Some(t.clone()))),
    }).collect();
    if files.is_empty() { return; }
    let mut s = store().lock().unwrap();
    let runs = s.entry(sid.to_string()).or_default();
    runs.push(Run { cwd: cwd.to_path_buf(), files });
    if runs.len() > 10 { runs.remove(0); }
}

/// Only plain relative paths: a path from the network must never reach outside the work folder.
fn safe(p: &str) -> bool { !p.is_empty() && Path::new(p).components().all(|c| matches!(c, Component::Normal(_))) }

fn find<'a>(runs: &'a mut [Run], path: &str) -> Option<&'a mut Run> { runs.iter_mut().rev().find(|r| r.files.contains_key(path)) }

/// Can this file still be put back?
pub fn can(sid: &str, path: &str) -> bool {
    store().lock().unwrap().get_mut(sid).is_some_and(|r| find(r, path).is_some())
}

/// Is there anything left to undo from the latest run?
pub fn has_last(sid: &str) -> bool {
    store().lock().unwrap().get(sid).and_then(|r| r.last()).is_some_and(|r| !r.files.is_empty())
}

/// Keep this file as the agent left it. It can no longer be rejected.
pub fn accept(sid: &str, path: &str) {
    if let Some(r) = store().lock().unwrap().get_mut(sid).and_then(|r| find(r, path)) { r.files.remove(path); }
}

/// Put the file back to how it was before the run.
pub fn reject(sid: &str, path: &str) -> Result<(), String> {
    if !safe(path) { return Err(format!("refusing path {path}")); }
    let mut s = store().lock().unwrap();
    let run = s.get_mut(sid).and_then(|r| find(r, path)).ok_or("nothing to restore for that file")?;
    let full = run.cwd.join(path);
    match run.files.get(path).cloned().flatten() {
        None => match std::fs::remove_file(&full) { Ok(()) => {}, Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}, Err(e) => return Err(e.to_string()) },
        Some(text) => {
            if let Some(d) = full.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
            std::fs::write(&full, text).map_err(|e| e.to_string())?;
        }
    }
    run.files.remove(path);
    Ok(())
}

/// Undo everything the latest run left unreviewed. Returns the files put back.
pub fn undo_last(sid: &str) -> Result<Vec<String>, String> {
    let paths: Vec<String> = {
        let s = store().lock().unwrap();
        s.get(sid).and_then(|r| r.last()).map(|r| r.files.keys().cloned().collect()).unwrap_or_default()
    };
    if paths.is_empty() { return Err("nothing to undo".into()); }
    let mut done = vec![];
    for p in paths { reject(sid, &p)?; done.push(p); }
    done.sort();
    Ok(done)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejecting_restores_modified_created_and_deleted_files() {
        let dir = std::env::temp_dir().join(format!("mb-undo-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // state after the run: a.txt modified, b.txt created, c.txt deleted
        std::fs::write(dir.join("a.txt"), "new").unwrap();
        std::fs::write(dir.join("b.txt"), "made").unwrap();
        let before: HashMap<String, String> = [("a.txt".into(), "old".into()), ("c.txt".into(), "gone".into())].into();
        let fc = |p: &str, k: &str| FileChange { path: p.into(), kind: k.into(), diff: String::new() };
        record("t", &dir, &[fc("a.txt", "modified"), fc("b.txt", "created"), fc("c.txt", "deleted")], &before);
        assert!(has_last("t") && can("t", "a.txt"));
        reject("t", "a.txt").unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("a.txt")).unwrap(), "old");
        assert!(!can("t", "a.txt"));
        accept("t", "c.txt");
        assert_eq!(undo_last("t").unwrap(), vec!["b.txt".to_string()]);
        assert!(!dir.join("b.txt").exists() && !dir.join("c.txt").exists());
        assert!(!has_last("t"));
        assert!(reject("t", "../x").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
