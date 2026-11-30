// Real usage, read from what each agent keeps on this machine, so it covers everything run with Claude Code, Codex or
// Antigravity, not only runs started from manybots. Port of desktop/src/providers.rs.
//   Claude       ~/.claude/projects/**/*.jsonl                one `message.usage` per API response
//   Codex        ~/.codex/sessions/**/rollout-*.jsonl         running `token_count` totals, plus the plan's rate limits
//   Antigravity  ~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript_full.jsonl
// The logs are big, so each file's per-day totals are cached by size and mtime and only changed files are read again.
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");

const KEEP_DAYS = 30, DAY_MS = 86400000;
const cacheFile = path.join(os.homedir(), ".manybots", "providers.json");

/** UTC day number from an ISO timestamp such as 2026-11-17T19:34:42.153Z. */
const dayOf = (ts) => { const t = Date.parse(ts); return Number.isNaN(t) ? null : Math.floor(t / DAY_MS); };
const bump = (days, day, d) => { const x = (days[day] ||= { req: 0, input: 0, cached: 0, output: 0 }); for (const k in d) x[k] += d[k]; };
const windowName = (m) => (m % 10080 === 0 ? (m === 10080 ? "7-day" : `${m / 10080}-week`) : m % 1440 === 0 ? `${m / 1440}-day` : m % 60 === 0 ? `${m / 60}-hour` : `${m}-min`);

async function lines(file, fn) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const l of rl) fn(l);
}

async function claudeFile(file) {
  // A response is logged once per content block with the same id; the last copy has the final counts.
  const last = new Map(); let n = 0;
  await lines(file, (line) => {
    if (!line.includes('"usage"')) return;
    let l; try { l = JSON.parse(line); } catch { return; }
    const u = l.message?.usage, day = l.timestamp && dayOf(l.timestamp);
    if (!u || day == null) return;
    const key = `${l.message.id || ""}${l.requestId || ""}`;
    last.set(key || `#${n++}`, [day, { req: 1, input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), cached: u.cache_read_input_tokens || 0, output: u.output_tokens || 0 }]);
  });
  const e = { days: {} }; for (const [day, t] of last.values()) bump(e.days, day, t);
  return e;
}

async function codexFile(file) {
  const e = { days: {}, limits: null }; let prev = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 };
  await lines(file, (line) => {
    if (!line.includes('"token_count"')) return;
    let l; try { l = JSON.parse(line); } catch { return; }
    const p = l.payload, day = l.timestamp && dayOf(l.timestamp); if (!p || day == null) return;
    const t = p.info?.total_token_usage;
    if (t && JSON.stringify(t) !== JSON.stringify(prev)) {
      // totals only grow inside one session; a drop means a new counter, so count it from zero
      const base = t.input_tokens >= prev.input_tokens && t.output_tokens >= prev.output_tokens ? prev : { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 };
      const din = (t.input_tokens || 0) - base.input_tokens, dc = Math.max(0, (t.cached_input_tokens || 0) - base.cached_input_tokens);
      bump(e.days, day, { req: 1, input: Math.max(0, din - dc), cached: dc, output: (t.output_tokens || 0) - base.output_tokens });
      prev = { input_tokens: t.input_tokens || 0, cached_input_tokens: t.cached_input_tokens || 0, output_tokens: t.output_tokens || 0 };
    }
    const rl = p.rate_limits;
    if (rl) {
      const list = [rl.primary, rl.secondary].filter((w) => w && w.window_minutes && w.resets_at).map((w) => ({ name: windowName(w.window_minutes), pct: w.used_percent, resets: w.resets_at }));
      if (list.length) e.limits = [Date.parse(l.timestamp), list];
    }
  });
  return e;
}

async function antigravityFile(file) {
  const e = { days: {} };
  await lines(file, (line) => {
    if (!line.includes('"input_tokens"')) return;
    let l; try { l = JSON.parse(line); } catch { return; }
    const day = l.source === "MODEL" && l.created_at && dayOf(l.created_at); if (day == null || day === false) return;
    bump(e.days, day, { req: 1, input: l.input_tokens || 0, cached: l.cache_read_tokens || 0, output: l.output_tokens || 0 });
  });
  return e;
}

function jsonlUnder(dir, ok, out = []) {
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) jsonlUnder(p, ok, out); else if (e.name.endsWith(".jsonl") && ok(e.name)) out.push(p);
  }
  return out;
}

async function build(files, parse, cache, now) {
  const prov = { days: {}, limits: [], limitsAt: 0, files: files.length }, floor = Math.floor(now / DAY_MS) - KEEP_DAYS;
  for (const f of files) {
    let st; try { st = fs.statSync(f); } catch { continue; }
    let e = cache[f];
    if (!e || e.mtime !== st.mtimeMs || e.size !== st.size) {
      try { e = { ...(await parse(f)), mtime: st.mtimeMs, size: st.size }; } catch { continue; }
      cache[f] = e;
    }
    for (const [d, t] of Object.entries(e.days)) if (+d >= floor) bump(prov.days, d, t);
    if (e.limits && e.limits[0] >= prov.limitsAt) { prov.limitsAt = e.limits[0]; prov.limits = e.limits[1]; }
  }
  return prov;
}

/** Read every agent's logs. Slow the first time, quick after. */
async function scan() {
  const now = Date.now(), home = os.homedir();
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheFile, "utf8")); } catch {}
  const c = jsonlUnder(path.join(home, ".claude/projects"), () => true);
  const x = jsonlUnder(path.join(home, ".codex/sessions"), (n) => n.startsWith("rollout-"));
  const g = jsonlUnder(path.join(home, ".gemini/antigravity-cli/brain"), (n) => n === "transcript_full.jsonl");
  const live = new Set([...c, ...x, ...g]);
  const report = { claude: await build(c, claudeFile, cache, now), codex: await build(x, codexFile, cache, now), antigravity: await build(g, antigravityFile, cache, now), at: now };
  for (const k of Object.keys(cache)) if (!live.has(k)) delete cache[k];
  try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(cache)); } catch {}
  return report;
}

module.exports = { scan, dayOf, windowName, claudeFile, codexFile, antigravityFile };
