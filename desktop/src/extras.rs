//! Small things kept on this machine: spend limits, saved prompts, and a text index of past chats for search.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

fn path(name: &str) -> std::path::PathBuf { crate::history::dir().join(name) }

fn read<T: for<'a> Deserialize<'a>>(name: &str) -> Option<T> { serde_json::from_slice(&std::fs::read(path(name)).ok()?).ok() }

fn write<T: Serialize>(name: &str, v: &T) { if let Ok(b) = serde_json::to_vec(v) { let _ = std::fs::write(path(name), b); } }

// ---- budget ----

/// A limit on what a session may use. `percent` limits compare with the plan's fullest window, otherwise with spend in dollars.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Budget {
    pub percent: bool,
    pub stop: bool, // stop the agent at the limit instead of only warning
    pub limit: f64, // 0 = no limit
}

impl Default for Budget { fn default() -> Self { Self { percent: false, stop: false, limit: 0.0 } } }

impl Budget {
    pub fn load() -> Self { read("budget.json").unwrap_or_default() }
    pub fn save(&self) { write("budget.json", self); }

    /// What the session has used so far, in this budget's unit. None when the agent does not report it.
    pub fn used(&self, cost: Option<f64>, pct: Option<f64>) -> Option<f64> { if self.percent { pct } else { cost } }

    pub fn exceeded(&self, cost: Option<f64>, pct: Option<f64>) -> bool {
        self.limit > 0.0 && self.used(cost, pct).is_some_and(|u| u >= self.limit)
    }

    pub fn unit(&self, v: f64) -> String { if self.percent { format!("{v:.0}%") } else { format!("${v:.2}") } }
}

// ---- saved prompts ----

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Saved { pub name: String, pub text: String }

pub fn prompts() -> Vec<Saved> {
    read("prompts.json").unwrap_or_else(|| ["Explain this code|Explain what this project does and how it is laid out.",
        "Write tests|Write tests for the code I changed last, run them, and fix what fails.",
        "Review changes|Review the uncommitted changes in this folder. List bugs and risks first.",
        "Use the clipboard|{{clipboard}}"]
        .iter().filter_map(|s| s.split_once('|')).map(|(n, t)| Saved { name: n.into(), text: t.into() }).collect())
}

pub fn save_prompts(v: &[Saved]) { write("prompts.json", &v); }

/// Templates may use {{clipboard}} and {{folder}}.
pub fn fill(text: &str, clipboard: &str, folder: &str) -> String { text.replace("{{clipboard}}", clipboard).replace("{{folder}}", folder) }

// ---- history search ----

const INDEX_MAX: usize = 40_000;

pub fn load_index() -> HashMap<String, String> { read("index.json").unwrap_or_default() }
pub fn save_index(m: &HashMap<String, String>) { write("index.json", m); }

/// Keep the most recent text when a chat is longer than the index holds.
pub fn clip(mut s: String) -> String {
    if s.len() > INDEX_MAX {
        let mut cut = s.len() - INDEX_MAX;
        while !s.is_char_boundary(cut) { cut += 1; }
        s = s[cut..].to_string();
    }
    s
}

pub fn contains(hay: &str, q: &str) -> bool { hay.to_lowercase().contains(&q.to_lowercase()) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budget_compares_in_its_own_unit() {
        let b = Budget { percent: false, stop: true, limit: 2.0 };
        assert!(!b.exceeded(Some(1.99), Some(99.0)) && b.exceeded(Some(2.0), None));
        assert!(!b.exceeded(None, Some(99.0))); // cost unknown: cannot be exceeded
        let p = Budget { percent: true, stop: false, limit: 80.0 };
        assert!(p.exceeded(None, Some(81.0)) && !p.exceeded(Some(500.0), Some(10.0)));
        assert!(!Budget::default().exceeded(Some(1e9), Some(100.0)));
        assert_eq!(p.unit(80.4), "80%");
    }

    #[test]
    fn templates_fill_and_index_clips_on_a_char_boundary() {
        assert_eq!(fill("do {{clipboard}} in {{folder}}", "X", "/p"), "do X in /p");
        let long = "é".repeat(INDEX_MAX);
        assert!(clip(long).len() <= INDEX_MAX);
        assert!(contains("Fix the Login bug", "login"));
    }
}
