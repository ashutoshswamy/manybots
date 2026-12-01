// Runs prompts addressed to this machine and streams output back to the relay. Port of desktop/src/runner.rs.
const fs = require("fs");
const os = require("os");
const path = require("path");
const agent = require("./agent");
const difftext = require("./difftext");
const undo = require("./undo");

const TEXT_FILE_MAX = 64 * 1024, TEXT_TOTAL_MAX = 8 * 1024 * 1024;

const SKIP = new Set(["node_modules", "target", "dist", "build", "__pycache__", "venv", "out", "coverage"]);

function snapshot(root) {
  const out = new Map();
  const walk = (dir, depth) => {
    if (depth > 12 || out.size > 20000) return;
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith(".") && !SKIP.has(e.name)) walk(p, depth + 1); }
      else if (e.isFile()) { try { const s = fs.statSync(p); out.set(path.relative(root, p), `${s.mtimeMs}:${s.size}`); } catch {} }
    }
  };
  walk(root, 0);
  return out;
}

/** What the small text files in the folder say right now, so what the agent changes can be shown as a diff. */
function snapshotText(dir) {
  const out = new Map(); let total = 0;
  for (const [rel, sig] of snapshot(dir)) {
    const size = +sig.split(":")[1];
    if (size > TEXT_FILE_MAX || total + size > TEXT_TOTAL_MAX) continue;
    try { const t = fs.readFileSync(path.join(dir, rel), "utf8"); total += t.length; out.set(rel, t); } catch {}
  }
  return out;
}

/** Files that differ between two snapshots, whatever the agent used to edit them. */
function diff(before, after) {
  const v = [];
  for (const [p, a] of after) {
    if (!before.has(p)) v.push({ path: p, kind: "created", diff: "" });
    else if (before.get(p) !== a) v.push({ path: p, kind: "modified", diff: "" });
  }
  for (const p of before.keys()) if (!after.has(p)) v.push({ path: p, kind: "deleted", diff: "" });
  return v.sort((a, b) => (a.path < b.path ? -1 : 1)).slice(0, 200);
}

const stops = new Map();
/** Cuts off the prompt now running for this session. The agent process is killed. */
const stop = (sid) => stops.get(sid)?.abort();

function workdir(sid) {
  const d = path.join(os.tmpdir(), "manybots", sid);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** ctx: { folder: () => string|null, access: () => "files"|"web"|"everything", state: {aid} } */
async function runJob(api, agentName, prompt, ctx) {
  let cwd;
  try { cwd = ctx.folder() || workdir(api.sid); } catch (e) { return api.run("error", String(e.message)).catch(() => {}); }
  const before = snapshot(cwd), beforeText = snapshotText(cwd);
  const ctl = new AbortController();
  stops.set(api.sid, ctl);
  let buf = "", stopped = false;
  const flush = async () => { const t = buf; buf = ""; if (t) await api.run("chunk", t).catch(() => {}); };
  const beat = setInterval(() => api.run("heartbeat").catch(() => { stopped = true; ctl.abort(); }), 15000);
  const tick = setInterval(flush, 120);
  // Emissions are chained so tool/usage posts keep their order relative to prose.
  let q = Promise.resolve();
  const emit = (o) => { q = q.then(async () => {
    if (o.text) buf += o.text;
    else if (o.tool) { await flush(); await api.tool(o.tool).catch(() => {}); }
    else if (o.usage) { await flush(); await api.usage(o.usage).catch(() => {}); }
    else if (o.denials) ctx.onDenials?.(o.denials);
  }); };

  let error = null;
  try {
    await agent.run({ agent: agentName, cwd, prompt, access: ctx.access(), state: ctx.state, emit, signal: ctl.signal, perm: ctx.perm?.(), allow: ctx.allow?.(), onAsk: ctx.ask, cap: ctx.cap?.() });
  } catch (e) { error = e.name === "AbortError" ? null : String(e.message || e); }
  clearInterval(beat); clearInterval(tick);
  await q; await flush();
  stops.delete(api.sid);
  if (ctl.signal.aborted) await api.run("chunk", "\n*Stopped.*\n").catch(() => {});

  const changes = diff(before, snapshot(cwd));
  for (const c of changes.slice(0, 12)) { // the chat card shows twelve files
    let now = null; try { const t = fs.readFileSync(path.join(cwd, c.path), "utf8"); if (t.length <= TEXT_FILE_MAX) now = t; } catch {}
    const old = beforeText.get(c.path);
    c.diff = c.kind === "created" && now != null ? difftext.whole(now, true) : c.kind === "deleted" && old != null ? difftext.whole(old, false)
      : c.kind === "modified" && old != null && now != null ? difftext.unified(old, now) : "";
  }
  undo.record(api.sid, cwd, changes, beforeText);
  if (changes.length) await api.files(changes).catch(() => {});
  await api.run(error ? "error" : "done", error || "").catch(() => {});
}

/** Forwards relay events to `onEvent` and claims each addressed run at most once. */
function sessionLoop(api, j, ctx, onEvent) {
  const state = (ctx.state ||= { aid: null }); // kept across a restart so the agent's conversation continues
  return api.events(async (ev) => {
    const canRun = j.role === "owner" || (j.role === "editor" && (j.mode === "local" || ctx.willing?.()));
    if (canRun && ev.type === "user" && ev.target === j.mid && ev.id) {
      try {
        const job = await api.claim(ev.id);
        runJob(job, j.agent, ev.text || "", ctx);
      } catch { /* someone else claimed it */ }
    }
    onEvent(ev);
  });
}

module.exports = { sessionLoop, stop, snapshot, diff, snapshotText, workdir };
