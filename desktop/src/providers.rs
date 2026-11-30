//! Real usage, read from what each agent keeps on this machine, so it covers everything you ran with Claude Code,
//! Codex or Antigravity, not only runs started from manybots:
//!   Claude       ~/.claude/projects/**/*.jsonl   one `message.usage` per API response
//!   Codex        ~/.codex/sessions/**/rollout-*.jsonl   running `token_count` totals, plus the plan's rate limits
//!   Antigravity  ~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript_full.jsonl
//! The logs are big (gigabytes), so each file's per-day totals are cached by size and modified time and only changed
//! files are read again. Claude resumes can copy earlier messages into a new file, so its totals may run a little high.
use crate::api::Limit;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::io::BufRead;
use std::path::{Path, PathBuf};

const KEEP_DAYS: u64 = 30;
const DAY_MS: u64 = 86_400_000;

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct DayTotals { pub req: u64, pub input: u64, pub cached: u64, pub output: u64 }

impl DayTotals {
    fn add(&mut self, o: &DayTotals) { self.req += o.req; self.input += o.input; self.cached += o.cached; self.output += o.output; }
    pub fn tokens(&self) -> u64 { self.input + self.output }
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
struct FileEntry {
    mtime: u64,
    size: u64,
    days: BTreeMap<u64, DayTotals>, // UTC day number
    limits: Option<(u64, Vec<Limit>)>, // when they were reported (ms), and what
}

#[derive(Default, Clone, Debug)]
pub struct Provider {
    pub days: BTreeMap<u64, DayTotals>,
    pub limits: Vec<Limit>,
    pub limits_at: u64,
    pub files: usize,
}

impl Provider {
    /// Sum of the last `n` days, ending today.
    pub fn span(&self, n: u64, now_ms: u64) -> DayTotals {
        let today = now_ms / DAY_MS;
        let mut t = DayTotals::default();
        for (_, d) in self.days.range((today + 1).saturating_sub(n)..=today) { t.add(d); }
        t
    }

    /// Tokens per day for the last `n` days, oldest first.
    pub fn last_days(&self, n: u64, now_ms: u64) -> Vec<u64> {
        let today = now_ms / DAY_MS;
        (0..n).map(|i| self.days.get(&(today + 1 + i - n)).map_or(0, |d| d.tokens())).collect()
    }
}

#[derive(Default, Clone, Debug)]
pub struct Report { pub claude: Provider, pub codex: Provider, pub antigravity: Provider, pub at: u64 }

impl Report {
    pub fn agent(&self, name: &str) -> &Provider { match name { "claude" => &self.claude, "antigravity" => &self.antigravity, _ => &self.codex } }
}

/// UTC day number from an ISO timestamp such as 2026-11-17T19:34:42.153Z.
fn day_of(ts: &str) -> Option<u64> {
    let (y, m, d) = (ts.get(0..4)?.parse::<i64>().ok()?, ts.get(5..7)?.parse::<i64>().ok()?, ts.get(8..10)?.parse::<i64>().ok()?);
    let (y, m) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * m + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    u64::try_from(era * 146_097 + doe - 719_468).ok()
}

// ---- Claude ----

#[derive(Deserialize)]
struct CLine { timestamp: Option<String>, #[serde(rename = "requestId")] request_id: Option<String>, message: Option<CMsg> }
#[derive(Deserialize)]
struct CMsg { id: Option<String>, usage: Option<CUsage> }
#[derive(Deserialize)]
struct CUsage {
    #[serde(default)] input_tokens: u64,
    #[serde(default)] cache_creation_input_tokens: u64,
    #[serde(default)] cache_read_input_tokens: u64,
    #[serde(default)] output_tokens: u64,
}

fn claude_file(r: impl BufRead) -> FileEntry {
    // A response is logged once per content block with the same id; the last copy has the final counts.
    let mut last: HashMap<String, (u64, DayTotals)> = HashMap::new();
    for line in r.lines().map_while(Result::ok) {
        if !line.contains("\"usage\"") { continue; }
        let Ok(l) = serde_json::from_str::<CLine>(&line) else { continue };
        let (Some(m), Some(day)) = (l.message, l.timestamp.as_deref().and_then(day_of)) else { continue };
        let Some(u) = m.usage else { continue };
        let key = format!("{}{}", m.id.unwrap_or_default(), l.request_id.unwrap_or_default());
        let t = DayTotals { req: 1, input: u.input_tokens + u.cache_creation_input_tokens, cached: u.cache_read_input_tokens, output: u.output_tokens };
        if key.is_empty() { last.insert(format!("{}", last.len()), (day, t)); } else { last.insert(key, (day, t)); }
    }
    let mut e = FileEntry::default();
    for (day, t) in last.into_values() { e.days.entry(day).or_default().add(&t); }
    e
}

// ---- Codex ----

#[derive(Deserialize)]
struct XLine { timestamp: Option<String>, payload: Option<XPayload> }
#[derive(Deserialize)]
struct XPayload { info: Option<XInfo>, rate_limits: Option<XLimits> }
#[derive(Deserialize)]
struct XInfo { total_token_usage: Option<XTotal> }
#[derive(Deserialize, Default, Clone, Copy, PartialEq)]
struct XTotal {
    #[serde(default)] input_tokens: u64,
    #[serde(default)] cached_input_tokens: u64,
    #[serde(default)] output_tokens: u64,
}
#[derive(Deserialize)]
struct XLimits { primary: Option<XWindow>, secondary: Option<XWindow> }
#[derive(Deserialize)]
struct XWindow { used_percent: f64, window_minutes: Option<u64>, resets_at: Option<u64> }

fn window_name(minutes: u64) -> String {
    match minutes { 300 => "5-hour".into(), 10080 => "Weekly".into(), m if m % 1440 == 0 => format!("{}-day", m / 1440), m if m % 60 == 0 => format!("{}-hour", m / 60), m => format!("{m}-minute") }
}

fn codex_file(r: impl BufRead) -> FileEntry {
    let (mut e, mut prev) = (FileEntry::default(), XTotal::default());
    for line in r.lines().map_while(Result::ok) {
        if !line.contains("\"token_count\"") { continue; }
        let Ok(l) = serde_json::from_str::<XLine>(&line) else { continue };
        let (Some(p), Some(ts)) = (l.payload, l.timestamp) else { continue };
        let Some(day) = day_of(&ts) else { continue };
        if let Some(t) = p.info.and_then(|i| i.total_token_usage).filter(|t| *t != prev) {
            // totals only grow inside one session; a drop means a new counter, so count it from zero
            let base = if t.input_tokens >= prev.input_tokens && t.output_tokens >= prev.output_tokens { prev } else { XTotal::default() };
            let (din, dcached) = (t.input_tokens - base.input_tokens, t.cached_input_tokens.saturating_sub(base.cached_input_tokens));
            let d = e.days.entry(day).or_default();
            d.req += 1; d.input += din.saturating_sub(dcached); d.cached += dcached; d.output += t.output_tokens - base.output_tokens;
            prev = t;
        }
        if let Some(rl) = p.rate_limits {
            let at = ts_ms(&ts);
            let list: Vec<Limit> = [rl.primary, rl.secondary].into_iter().flatten().filter_map(|w| Some(Limit {
                name: window_name(w.window_minutes?), pct: w.used_percent, resets: w.resets_at?,
            })).collect();
            if !list.is_empty() { e.limits = Some((at, list)); }
        }
    }
    e
}

/// Milliseconds for the ordering of two timestamps; day resolution plus the time of day is enough.
fn ts_ms(ts: &str) -> u64 {
    let secs = |r: std::ops::Range<usize>| ts.get(r).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    day_of(ts).unwrap_or(0) * DAY_MS + (secs(11..13) * 3600 + secs(14..16) * 60 + secs(17..19)) * 1000
}

// ---- Antigravity ----

#[derive(Deserialize)]
struct GLine { created_at: Option<String>, source: Option<String>, input_tokens: Option<u64>, cache_read_tokens: Option<u64>, output_tokens: Option<u64> }

fn antigravity_file(r: impl BufRead) -> FileEntry {
    let mut e = FileEntry::default();
    for line in r.lines().map_while(Result::ok) {
        if !line.contains("\"input_tokens\"") { continue; }
        let Ok(l) = serde_json::from_str::<GLine>(&line) else { continue };
        if l.source.as_deref() != Some("MODEL") { continue; }
        let Some(day) = l.created_at.as_deref().and_then(day_of) else { continue };
        let d = e.days.entry(day).or_default();
        d.req += 1; d.input += l.input_tokens.unwrap_or(0); d.cached += l.cache_read_tokens.unwrap_or(0); d.output += l.output_tokens.unwrap_or(0);
    }
    e
}

// ---- walking and caching ----

fn jsonl_under(dir: &Path, name_ok: &dyn Fn(&str) -> bool, out: &mut Vec<PathBuf>) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() { jsonl_under(&p, name_ok, out); }
        else if p.extension().is_some_and(|x| x == "jsonl") && p.file_name().and_then(|n| n.to_str()).is_some_and(name_ok) { out.push(p); }
    }
}

fn files_of(home: &Path) -> [Vec<PathBuf>; 3] {
    let (mut claude, mut codex, mut agy) = (vec![], vec![], vec![]);
    jsonl_under(&home.join(".claude/projects"), &|_| true, &mut claude);
    jsonl_under(&home.join(".codex/sessions"), &|n| n.starts_with("rollout-"), &mut codex);
    jsonl_under(&home.join(".gemini/antigravity-cli/brain"), &|n| n == "transcript_full.jsonl", &mut agy);
    [claude, codex, agy]
}

fn cache_file() -> PathBuf { crate::history::dir().join("provider-cache.json") }

fn build(files: Vec<PathBuf>, parse: fn(std::io::BufReader<std::fs::File>) -> FileEntry, cache: &mut HashMap<String, FileEntry>, now_ms: u64) -> Provider {
    let cutoff = (now_ms / DAY_MS).saturating_sub(KEEP_DAYS);
    let mut p = Provider::default();
    for path in files {
        let Ok(meta) = std::fs::metadata(&path) else { continue };
        let mtime = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        if mtime / DAY_MS < cutoff { continue; } // nothing in it can be from the last month
        let key = path.to_string_lossy().to_string();
        if cache.get(&key).is_none_or(|e| e.mtime != mtime || e.size != meta.len()) {
            let Ok(f) = std::fs::File::open(&path) else { continue };
            let mut e = parse(std::io::BufReader::with_capacity(1 << 20, f));
            e.mtime = mtime; e.size = meta.len();
            cache.insert(key.clone(), e);
        }
        let e = &cache[&key];
        p.files += 1;
        for (day, t) in e.days.range(cutoff..) { p.days.entry(*day).or_default().add(t); }
        if let Some((at, l)) = &e.limits { if *at >= p.limits_at { p.limits_at = *at; p.limits = l.clone(); } }
    }
    p
}

/// Read every agent's logs. Slow the first time, quick after; call it off the UI thread.
pub fn scan() -> Report {
    let now = crate::history::now();
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
    let mut cache: HashMap<String, FileEntry> = std::fs::read_to_string(cache_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let [c, x, g] = files_of(&home);
    let live: std::collections::HashSet<String> = c.iter().chain(&x).chain(&g).map(|p| p.to_string_lossy().to_string()).collect();
    let report = Report {
        claude: build(c, |r| claude_file(r), &mut cache, now),
        codex: build(x, |r| codex_file(r), &mut cache, now),
        antigravity: build(g, |r| antigravity_file(r), &mut cache, now),
        at: now,
    };
    cache.retain(|k, _| live.contains(k));
    if let Ok(t) = serde_json::to_string(&cache) { let _ = std::fs::write(cache_file(), t); }
    report
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_count_from_the_epoch() {
        assert_eq!(day_of("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(day_of("2026-11-17T19:34:42.153Z"), Some(20_774));
    }

    #[test]
    fn claude_counts_each_response_once() {
        let l = |out| format!(r#"{{"timestamp":"2026-11-17T01:00:00Z","requestId":"r1","message":{{"id":"m1","usage":{{"input_tokens":2,"cache_creation_input_tokens":10,"cache_read_input_tokens":5,"output_tokens":{out}}}}}}}"#);
        let e = claude_file(format!("{}\n{}\nnot json\n", l(4), l(9)).as_bytes());
        assert_eq!(e.days[&20_774], DayTotals { req: 1, input: 12, cached: 5, output: 9 });
    }

    #[test]
    fn codex_counts_growth_and_reads_limits() {
        let l = |t: &str, i, c, o| format!(r#"{{"timestamp":"{t}","payload":{{"type":"token_count","info":{{"total_token_usage":{{"input_tokens":{i},"cached_input_tokens":{c},"output_tokens":{o}}}}},"rate_limits":{{"primary":{{"used_percent":31.0,"window_minutes":300,"resets_at":99}},"secondary":{{"used_percent":96.0,"window_minutes":10080,"resets_at":100}}}}}}}}"#);
        let e = codex_file(format!("{}\n{}\n{}\n", l("2026-11-17T01:00:00Z", 100, 60, 10), l("2026-11-17T02:00:00Z", 100, 60, 10), l("2026-11-17T03:00:00Z", 150, 90, 25)).as_bytes());
        assert_eq!(e.days[&20_774], DayTotals { req: 2, input: 60, cached: 90, output: 25 });
        let names: Vec<_> = e.limits.unwrap().1.into_iter().map(|l| (l.name, l.pct as u64)).collect();
        assert_eq!(names, [("5-hour".to_string(), 31), ("Weekly".to_string(), 96)]);
    }

    #[test]
    fn antigravity_counts_model_steps() {
        let e = antigravity_file(concat!(
            r#"{"source":"MODEL","created_at":"2026-11-17T01:00:00Z","input_tokens":10,"cache_read_tokens":3,"output_tokens":2}"#, "\n",
            r#"{"source":"USER_EXPLICIT","created_at":"2026-11-17T01:00:00Z","input_tokens":99}"#, "\n").as_bytes());
        assert_eq!(e.days[&20_774], DayTotals { req: 1, input: 10, cached: 3, output: 2 });
    }

    /// Reads this machine's real logs; run by hand with `cargo test real_scan -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_scan() {
        let t = std::time::Instant::now();
        let r = scan();
        let now = crate::history::now();
        for a in ["claude", "codex", "antigravity"] {
            let p = r.agent(a);
            println!("{a}: {} files, 30d {:?}, 7d {:?}, limits {:?}", p.files, p.span(30, now), p.span(7, now), p.limits);
        }
        println!("first scan {:?}", t.elapsed());
        let t = std::time::Instant::now();
        scan();
        println!("cached scan {:?}", t.elapsed());
    }
}
