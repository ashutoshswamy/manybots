// Which model each agent uses on this machine, and the run controls that go with it. Empty means the agent's own default.
// Port of desktop/src/models.rs; stored in ~/.manybots/models.json, same keys.
const fs = require("fs");
const os = require("os");
const path = require("path");
const agent = require("./agent-bin");

const file = path.join(require("./datadir"), "models.json");
const LEVELS = ["low", "medium", "high", "xhigh", "max"];
let cache = null;
const all = () => (cache ||= (() => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } })());
const get = (k) => all()[k] || "";
function put(k, v) {
  const m = all(); if (v === "" || v == null) delete m[k]; else m[k] = String(v);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(m));
}
const reset = () => { cache = {}; fs.rmSync(file, { force: true }); };

const chosen = (a) => get(a);
const effort = (a) => get(`effort:${a}`);
const plan = (a) => get(`plan:${a}`) === "1";
const turns = (a) => parseInt(get(`turns:${a}`), 10) || 0;
const timeoutMin = () => Math.min(120, Math.max(1, parseInt(get("timeout"), 10) || 10));
const dirs = (a) => get(`dirs:${a}`).split("\n").filter(Boolean);
const notes = (a) => get(`notes:${a}`);
const fallback = (a) => get(`fallback:${a}`) !== "0"; // on unless switched off
const profile = (a) => get(`profile:${a}`);

/** Everything the controls menu reads, for one agent. */
const settings = (a) => ({ model: chosen(a), effort: effort(a), plan: plan(a), turns: turns(a), timeout: timeoutMin(), dirs: dirs(a), notes: notes(a), fallback: fallback(a), profile: profile(a) });
/** Apply a partial update from the UI. */
function update(a, p) {
  if ("model" in p) put(a, p.model);
  if ("effort" in p) put(`effort:${a}`, p.effort);
  if ("plan" in p) put(`plan:${a}`, p.plan ? "1" : "");
  if ("turns" in p) put(`turns:${a}`, +p.turns > 0 ? Math.floor(p.turns) : "");
  if ("timeout" in p) put("timeout", Math.min(120, Math.max(1, Math.floor(p.timeout) || 10)));
  if ("dirs" in p) put(`dirs:${a}`, p.dirs.join("\n"));
  if ("fallback" in p) put(`fallback:${a}`, p.fallback ? "" : "0");
  if ("profile" in p) put(`profile:${a}`, String(p.profile).trim().replace(/[^\w.-]/g, ""));
  if ("notes" in p) put(`notes:${a}`, String(p.notes).trim());
  return settings(a);
}

const codexCache = () => {
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), ".codex/models_cache.json"), "utf8")).models || []; } catch { return []; }
};
const codexDefault = () => {
  try { const m = fs.readFileSync(path.join(os.homedir(), ".codex/config.toml"), "utf8").split("\n").find((l) => l.startsWith("model = ")); return m && m.slice(8).trim().replace(/"/g, ""); } catch { return null; }
};
/** Context size of the model Codex will run, for the context meter. */
const codexWindow = () => { const want = chosen("codex") || codexDefault(); return want ? (codexCache().find((m) => m.slug === want) || {}).context_window ?? null : null; };

/** Every model worth offering: [{slug, label, efforts, window}]. */
async function options(a) {
  const mk = (slug, label, efforts = LEVELS, window = null) => ({ slug, label, efforts, window });
  if (a === "claude") return [["opus", "Opus (latest)"], ["sonnet", "Sonnet (latest)"], ["haiku", "Haiku (latest)"], ["claude-fable-5-2", "Fable 5.2"], ["claude-opus-5-5", "Opus 5.5"], ["claude-sonnet-5-5", "Sonnet 5.5"], ["claude-haiku-5-5", "Haiku 5.5"]].map(([s, l]) => mk(s, l));
  if (a === "codex") return codexCache().sort((x, y) => (x.priority ?? 999) - (y.priority ?? 999)).filter((m) => m.slug).map((m) =>
    mk(m.slug, `${m.display_name || m.slug}${m.visibility === "hide" ? " (internal)" : ""}`, (m.supported_reasoning_levels || []).map((e) => e.effort).filter(Boolean), m.context_window ?? null));
  const bin = agent.find("antigravity"); if (!bin) return [];
  const out = await new Promise((res) => { try { agent.execBin(bin, ["models"], { timeout: 15000 }, (_e, o) => res(o || "")); } catch { res(""); } });
  return out.split("\n").map((l) => l.trim().replace(/^[-* ]+/, "").split(/\s+/)[0]).filter((t) => t && t.length < 60 && /^[A-Za-z0-9\-_.:/]+$/.test(t) && /[\d-]/.test(t)).map((t) => mk(t, t));
}

module.exports = { chosen, effort, plan, turns, timeoutMin, dirs, notes, settings, update, reset, codexWindow, options, LEVELS };
