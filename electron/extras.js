// Small things kept on this machine: spend limits, saved prompts, and a text index of past chats for search.
// Port of desktop/src/extras.rs; same files in ~/.manybots.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = path.join(os.homedir(), ".manybots");
const read = (name, dflt) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { return dflt; } };
const write = (name, v) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(v)); };

// A limit on what a session may use. `percent` compares with the plan's fullest window, otherwise with spend in dollars.
const budget = { load: () => ({ percent: false, stop: false, limit: 0, ...read("budget.json", {}) }), save: (b) => write("budget.json", b) };
const used = (b, cost, pct) => (b.percent ? pct : cost);
const exceeded = (b, cost, pct) => { const u = used(b, cost, pct); return b.limit > 0 && u != null && u >= b.limit; };
const unit = (b, v) => (b.percent ? `${v.toFixed(0)}%` : `$${v.toFixed(2)}`);

// How agent output and teammate prompts are handled. Defaults keep the old behaviour: owner approves, transcript follows output.
const prefs = { load: () => ({ autoApprove: false, autoScroll: true, review: "auto", actions: "auto", ...read("prefs.json", {}) }), save: (p) => write("prefs.json", p) };

const prompts = () => read("prompts.json", []);
const savePrompts = (v) => write("prompts.json", v);
/** Templates may use {{clipboard}} and {{folder}}. */
const fill = (text, clipboard, folder) => text.replaceAll("{{clipboard}}", clipboard).replaceAll("{{folder}}", folder);

const INDEX_MAX = 40000;
const loadIndex = () => read("index.json", {});
const saveIndex = (m) => write("index.json", m);
const clip = (s) => (s.length > INDEX_MAX ? s.slice(-INDEX_MAX) : s);

module.exports = { prefs, budget, used, exceeded, unit, prompts, savePrompts, fill, loadIndex, saveIndex, clip };
