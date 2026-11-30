//! Usage from runs that happened on THIS machine, kept across sessions for the dashboard.
//! Runs by other people on their machines are not counted: they are not on your plan.
use crate::api::{Limit, Usage};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::{Mutex, OnceLock};

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Day { pub runs: u64, pub tokens: u64 }

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct AgentUsage {
    pub runs: u64,
    pub input: u64,
    pub cached: u64,
    pub output: u64,
    pub cost: f64,
    pub limits: Vec<Limit>,
    pub limits_at: u64, // ms when `limits` was last reported
    pub days: BTreeMap<u64, Day>, // UTC day number -> totals
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Store { pub claude: AgentUsage, pub codex: AgentUsage, #[serde(default)] pub antigravity: AgentUsage }

impl Store {
    pub fn agent(&self, name: &str) -> &AgentUsage { match name { "claude" => &self.claude, "antigravity" => &self.antigravity, _ => &self.codex } }

    fn add(&mut self, agent: &str, u: &Usage, now_ms: u64) {
        let a = match agent { "claude" => &mut self.claude, "antigravity" => &mut self.antigravity, _ => &mut self.codex };
        a.runs += 1; a.input += u.input; a.cached += u.cached; a.output += u.output; a.cost += u.cost.unwrap_or(0.0);
        if !u.limits.is_empty() { a.limits = u.limits.clone(); a.limits_at = now_ms; }
        let d = a.days.entry(now_ms / 86_400_000).or_default();
        d.runs += 1; d.tokens += u.input + u.output;
        let newest = a.days.keys().next_back().copied().unwrap_or(0);
        a.days.retain(|k, _| *k + 30 > newest); // keep a month
    }
}

fn cell() -> &'static Mutex<Store> {
    static C: OnceLock<Mutex<Store>> = OnceLock::new();
    C.get_or_init(|| {
        let s = std::fs::read_to_string(crate::history::dir().join("usage.json")).ok().and_then(|t| serde_json::from_str(&t).ok());
        Mutex::new(s.unwrap_or_default())
    })
}

/// Forget the totals held in memory, so they are not written back after the folder is wiped.
pub fn reset() { *cell().lock().unwrap() = Store::default(); }

pub fn record(agent: &str, u: &Usage) {
    let mut s = cell().lock().unwrap();
    s.add(agent, u, crate::history::now());
    if let Ok(t) = serde_json::to_string(&*s) { let _ = std::fs::write(crate::history::dir().join("usage.json"), t); }
}

pub fn snapshot() -> Store { cell().lock().unwrap().clone() }

/// Tokens per day for the last `n` days, oldest first, ending today.
pub fn last_days(a: &AgentUsage, n: u64, now_ms: u64) -> Vec<u64> {
    let today = now_ms / 86_400_000;
    (0..n).map(|i| a.days.get(&(today + 1 + i - n)).map_or(0, |d| d.tokens)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accumulates_and_buckets_by_day() {
        let mut s = Store::default();
        let u = |i, o| Usage { input: i, output: o, cost: Some(0.1), limits: vec![Limit { name: "5-hour".into(), pct: 10.0, resets: 1 }], ..Default::default() };
        let day = 86_400_000u64;
        s.add("claude", &u(10, 5), 100 * day);
        s.add("claude", &u(20, 5), 100 * day + 5);
        s.add("claude", &u(1, 1), 102 * day);
        s.add("codex", &Usage { input: 7, output: 3, ..Default::default() }, 102 * day);
        assert_eq!((s.claude.runs, s.claude.input, s.claude.output), (3, 31, 11));
        assert!((s.claude.cost - 0.3).abs() < 1e-9);
        assert_eq!(s.claude.limits_at, 102 * day);
        assert_eq!(last_days(&s.claude, 4, 102 * day), vec![0, 40, 0, 2]); // days 99..=102
        assert_eq!(s.codex.runs, 1);
        assert!(s.codex.limits.is_empty());
    }
}
