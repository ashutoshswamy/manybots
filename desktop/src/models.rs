//! Which model each agent uses on this machine. Empty means the agent's own default.
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tokio::process::Command;

/// One model an agent can run. `efforts` are the reasoning levels it accepts, `window` its context size in tokens.
#[derive(Clone, Debug, PartialEq)]
pub struct Opt { pub slug: String, pub label: String, pub efforts: Vec<String>, pub window: Option<u64> }

const LEVELS: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];

fn cell() -> &'static Mutex<HashMap<String, String>> {
    static C: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    C.get_or_init(|| {
        let saved = std::fs::read_to_string(crate::history::dir().join("models.json")).ok().and_then(|t| serde_json::from_str(&t).ok());
        Mutex::new(saved.unwrap_or_default())
    })
}

fn save(m: &HashMap<String, String>) {
    if let Ok(t) = serde_json::to_string(m) { let _ = std::fs::write(crate::history::dir().join("models.json"), t); }
}

/// The slug picked for this agent, or "" for its default. The runner reads this on every prompt.
pub fn chosen(agent: &str) -> String { cell().lock().unwrap().get(agent).cloned().unwrap_or_default() }
/// The effort level picked for this agent, or "" for the model's default.
pub fn effort(agent: &str) -> String { cell().lock().unwrap().get(&format!("effort:{agent}")).cloned().unwrap_or_default() }

pub fn reset() { cell().lock().unwrap().clear(); }

fn put(key: String, v: &str) {
    let mut m = cell().lock().unwrap();
    if v.is_empty() { m.remove(&key); } else { m.insert(key, v.into()); }
    save(&m);
}
pub fn set(agent: &str, slug: &str) { put(agent.into(), slug) }
pub fn set_effort(agent: &str, level: &str) { put(format!("effort:{agent}"), level) }

// ---- run controls: stored beside the model choice, read by the runner on every prompt ----
fn get(key: &str) -> String { cell().lock().unwrap().get(key).cloned().unwrap_or_default() }

/// Plan only: the agent reads and thinks but changes nothing.
pub fn plan(agent: &str) -> bool { get(&format!("plan:{agent}")) == "1" }
pub fn set_plan(agent: &str, on: bool) { put(format!("plan:{agent}"), if on { "1" } else { "" }) }

/// Most agent turns per prompt (Claude only). 0 = no limit.
pub fn turns(agent: &str) -> u32 { get(&format!("turns:{agent}")).parse().unwrap_or(0) }
pub fn set_turns(agent: &str, n: u32) { put(format!("turns:{agent}"), &if n == 0 { String::new() } else { n.to_string() }) }

/// How long one prompt may run before it is cut off, in minutes.
pub fn timeout_min() -> u64 { get("timeout").parse().unwrap_or(10).clamp(1, 120) }
pub fn set_timeout_min(m: u64) { put("timeout".into(), &m.clamp(1, 120).to_string()) }

/// Extra folders the agent may see besides the working folder.
pub fn dirs(agent: &str) -> Vec<String> { get(&format!("dirs:{agent}")).lines().filter(|l| !l.is_empty()).map(String::from).collect() }
pub fn set_dirs(agent: &str, v: &[String]) { put(format!("dirs:{agent}"), &v.join("\n")) }

/// Standing instructions added to every prompt.
pub fn notes(agent: &str) -> String { get(&format!("notes:{agent}")) }
pub fn set_notes(agent: &str, t: &str) { put(format!("notes:{agent}"), t.trim()) }

fn codex_cache() -> Vec<serde_json::Value> {
    let home = std::env::var("HOME").unwrap_or_default();
    let v: serde_json::Value = std::fs::read_to_string(std::path::Path::new(&home).join(".codex/models_cache.json")).ok()
        .and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    v["models"].as_array().cloned().unwrap_or_default()
}

/// The model Codex uses when none is picked: whatever ~/.codex/config.toml names.
fn codex_default() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let t = std::fs::read_to_string(std::path::Path::new(&home).join(".codex/config.toml")).ok()?;
    t.lines().find_map(|l| l.strip_prefix("model = ")).map(|v| v.trim().trim_matches('"').to_string())
}

/// Context size of the model Codex will run, for the context meter.
pub fn codex_window() -> Option<u64> {
    let want = Some(chosen("codex")).filter(|s| !s.is_empty()).or_else(codex_default)?;
    codex_cache().iter().find(|m| m["slug"] == want.as_str()).and_then(|m| m["context_window"].as_u64())
}

/// Every model worth offering. Claude takes aliases that always point at the current model of that tier, plus the exact
/// ids. Codex keeps the full list it last fetched in ~/.codex. Antigravity prints its own with `agy models`.
pub async fn options(agent: &str) -> Vec<Opt> {
    let levels = || LEVELS.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    match agent {
        "claude" => [
            ("opus", "Opus (latest)"), ("sonnet", "Sonnet (latest)"), ("haiku", "Haiku (latest)"),
            ("claude-fable-5-2", "Fable 5.2"), ("claude-opus-5-5", "Opus 5.5"), ("claude-sonnet-5-5", "Sonnet 5.5"), ("claude-haiku-5-5", "Haiku 5.5"),
        ].iter().map(|(s, l)| Opt { slug: (*s).into(), label: (*l).into(), efforts: levels(), window: None }).collect(),
        "codex" => {
            let mut all = codex_cache();
            all.sort_by_key(|m| m["priority"].as_i64().unwrap_or(999));
            all.iter().filter_map(|m| {
                let slug = m["slug"].as_str()?.to_string();
                let hidden = m["visibility"] == "hide";
                let efforts = m["supported_reasoning_levels"].as_array().into_iter().flatten().filter_map(|e| e["effort"].as_str().map(String::from)).collect();
                Some(Opt { label: format!("{}{}", m["display_name"].as_str().unwrap_or(&slug), if hidden { " (internal)" } else { "" }), slug, efforts, window: m["context_window"].as_u64() })
            }).collect()
        }
        _ => {
            let Some(bin) = crate::agent::find_bin("antigravity") else { return vec![] };
            let out = Command::new(bin).arg("models").stdin(std::process::Stdio::null()).output().await.ok();
            out.map(|o| String::from_utf8_lossy(&o.stdout).lines().filter_map(|l| {
                let t = l.trim().trim_start_matches(['-', '*', ' ']).split_whitespace().next()?;
                (!t.is_empty() && t.len() < 60 && t.chars().all(|c| c.is_ascii_alphanumeric() || "-_.:/".contains(c)) && t.chars().any(|c| c.is_ascii_digit() || c == '-'))
                    .then(|| Opt { slug: t.into(), label: t.into(), efforts: levels(), window: None })
            }).collect()).unwrap_or_default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn claude_offers_its_tiers_and_choice_round_trips() {
        let o = options("claude").await;
        assert!(o.iter().any(|x| x.slug == "opus") && o.iter().any(|x| x.slug == "claude-sonnet-5-5"));
        assert_eq!(o[0].efforts, ["low", "medium", "high", "xhigh", "max"]);
        assert_eq!(chosen("nobody"), "");
    }
}
