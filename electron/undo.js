// What each run changed, and the way back. Kept in memory on the machine that ran the agent: rejecting a file or undoing
// a run puts the text back as it was before the prompt. Port of desktop/src/undo.rs.
const fs = require("fs");
const path = require("path");

// Persisted to ~/.manybots/undo.json so a restart does not lose the way back. Most recent 30 sessions are kept.
const os = require("os");
const file = path.join(os.homedir(), ".manybots", "undo.json");
const store = new Map(); // sid -> [{ cwd, files: Map(path -> oldText | null) }]  (null = the run created the file)
try {
  for (const [sid, runs] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))))
    store.set(sid, runs.map((r) => ({ cwd: r.cwd, files: new Map(Object.entries(r.files)) })));
} catch {}
function save() {
  while (store.size > 30) store.delete(store.keys().next().value);
  const o = {};
  for (const [sid, runs] of store) { const rs = runs.filter((r) => r.files.size).map((r) => ({ cwd: r.cwd, files: Object.fromEntries(r.files) })); if (rs.length) o[sid] = rs; }
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(o), { mode: 0o600 }); } catch {}
}

/** Remember how to undo a finished run. Files whose old text was too big to snapshot cannot be restored and are skipped. */
function record(sid, cwd, changes, before) {
  const files = new Map();
  for (const c of changes) {
    if (c.kind === "created") files.set(c.path, null);
    else if (before.has(c.path)) files.set(c.path, before.get(c.path));
  }
  if (!files.size) return;
  const runs = store.get(sid) || []; store.set(sid, runs);
  runs.push({ cwd, files });
  if (runs.length > 10) runs.shift();
  save();
}

/** Only plain relative paths: a path from the network must never reach outside the work folder. */
const safe = (p) => !!p && !path.isAbsolute(p) && p.split(/[\\/]/).every((c) => c && c !== "." && c !== "..");
const find = (sid, p) => [...(store.get(sid) || [])].reverse().find((r) => r.files.has(p));

/** Every file of every run still open to review. */
const paths = (sid) => [...new Set((store.get(sid) || []).flatMap((r) => [...r.files.keys()]))];
const can = (sid, p) => !!find(sid, p);
const hasLast = (sid) => { const r = (store.get(sid) || []).at(-1); return !!r && r.files.size > 0; };
const accept = (sid, p) => { find(sid, p)?.files.delete(p); save(); };

function reject(sid, p) {
  if (!safe(p)) throw new Error(`refusing path ${p}`);
  const run = find(sid, p);
  if (!run) throw new Error("nothing to restore for that file");
  const full = path.join(run.cwd, p), old = run.files.get(p);
  if (old === null) fs.rmSync(full, { force: true });
  else { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, old); }
  run.files.delete(p);
  save();
}

/** Undo everything the latest run left unreviewed. Returns the files put back. */
function undoLast(sid) {
  const last = (store.get(sid) || []).at(-1);
  const paths = last ? [...last.files.keys()] : [];
  if (!paths.length) throw new Error("nothing to undo");
  paths.forEach((p) => reject(sid, p));
  return paths.sort();
}

module.exports = { record, paths, can, hasLast, accept, reject, undoLast, safe };
