// Panels around the transcript: files, terminal, browser, git, usage, commands & tools, saved prompts, palette, find, split.
// Plain functions that renderer.js calls; actions register into `acts`.
S.ui = { files: false, term: false, browser: false, live: false, find: false, findAt: 0, split: null, scrollHit: false };
S.cfg = {}; S.modelOpts = {}; S.prompts = []; S.index = {}; S.budget = { percent: false, stop: false, limit: 0 };
S.files = { sid: null, expanded: new Set([""]), cache: {}, ed: null };
S.terms = []; S.termCur = 0;
S.browser = { url: "", title: "", back: false, forward: false, loading: false, input: "" };
S.git = { st: null, msg: "", note: "", busy: false }; S.pal = { q: "", sel: 0 }; S.toolsTab = "commands"; S.toolsQ = "";
S.usageRep = null; S.scanning = false; S.newPrompt = "";

const lineText = (l) => (l.k === "msg" || l.k === "chat" || l.k === "note" ? l.text : l.k === "tool" ? `${l.t.name} ${l.t.summary} ${l.t.detail}` : l.k === "files" ? l.files.map((f) => f.path).join(" ") : "");
const hasText = (hay, q) => hay.toLowerCase().includes(q.toLowerCase());
const sessText = (s) => s.lines.map(lineText).join("\n");

// ---- find ----------------------------------------------------------------------------------------------------------------------------
function findHits(s) { const q = S.ui.findQ || ""; return q ? s.lines.map((l, i) => (hasText(lineText(l), q) ? i : -1)).filter((i) => i >= 0) : []; }
function findBar(s) {
  const n = findHits(s).length;
  return `<div class="findbar"><input class="input" id="findq" data-bind="findq" value="${esc(S.ui.findQ || "")}" placeholder="Find in this chat" autocomplete="off" style="max-width:300px;height:30px">
    <span class="muted" style="font-size:12px">${n ? `${(S.ui.findAt % n) + 1} of ${n}` : S.ui.findQ ? "no matches" : ""}</span>
    ${btn("ghost", "find-prev", "Prev")}${btn("ghost", "find-next", "Next")}${btn("ghost icon", "find-close", "", { icon: "x-mark" })}</div>`;
}
function stepHit(dir) { const s = sess(); const n = findHits(s).length; if (n) { S.ui.findAt = (S.ui.findAt + dir + n) % n; S.ui.scrollHit = true; render(); } }

// ---- files ---------------------------------------------------------------------------------------------------------------------------
async function loadDir(rel) {
  const sid = S.cur; if (!sid) return;
  try { S.files.cache[rel] = await mb.filesList(sid, rel); } catch (e) { S.files.cache[rel] = []; S.err = errMsg(e); }
  render();
}
function resetFiles() { Object.assign(S.files, { sid: S.cur, expanded: new Set([""]), cache: {}, ed: null }); if (S.cur) loadDir(""); }
function treeRows(rel, depth, out) {
  for (const n of S.files.cache[rel] || []) {
    out.push([n, depth]);
    if (n.dir && S.files.expanded.has(n.path)) treeRows(n.path, depth + 1, out);
  }
  return out;
}
function filesPanel() {
  if (S.files.sid !== S.cur) { setTimeout(resetFiles); return `<div class="filespanel"></div>`; }
  const rows = treeRows("", 0, []).map(([n, d]) => `<div class="tn ${S.files.ed?.path === n.path ? "on" : ""}" style="padding-left:${8 + d * 12}px" data-act="${n.dir ? "toggle-dir" : "open-file"}" data-path="${esc(n.path)}">${n.dir ? icon(S.files.expanded.has(n.path) ? "folder-open" : "squares-2x2") : `<span style="width:16px;flex:none"></span>`}<span class="trunc">${esc(n.name)}</span></div>`).join("");
  const ed = S.files.ed;
  const editor = ed ? `<div class="editor"><div class="row" style="gap:8px;padding:6px 10px;border-bottom:1px solid var(--border)"><b class="grow trunc" style="font:12px var(--mono)">${esc(ed.path)}${ed.text !== ed.orig ? " ●" : ""}</b><span class="muted" style="font-size:12px">${esc(ed.msg || "")}</span>${btn("quiet", "save-file", "Save", { style: "height:26px" })}${btn("ghost", "close-file", ed.discard ? "Discard changes?" : "Close", { style: "height:26px" })}</div>
    <textarea id="editor" data-bind="edText" spellcheck="false" wrap="off">${esc(ed.text)}</textarea></div>` : "";
  return `<div class="filespanel"><div class="tree"><div class="row" style="padding:6px 8px"><span class="label grow">Files</span>${btn("ghost icon", "files-refresh", "", { icon: "arrow-path", title: "Refresh" })}</div><div class="treelist" data-scroll="tree">${rows || `<div class="faint" style="padding:8px;font-size:12px">Empty folder</div>`}</div></div>${editor}</div>`;
}
async function openFile(rel) {
  rel = rel.replace(/:\d+(:\d+)?$/, "");
  S.ui.files = true;
  if (S.files.sid !== S.cur) resetFiles();
  try { const text = await mb.filesRead(S.cur, rel); S.files.ed = { path: rel, text, orig: text, msg: "", discard: false }; } catch (e) { S.err = errMsg(e); }
  render();
}

// ---- terminal ------------------------------------------------------------------------------------------------------------------------
const termTheme = () => { const c = (n) => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim(); return { background: c("bg"), foreground: c("fg"), cursor: c("accent"), selectionBackground: c("raised") }; };
async function newTerm() {
  const term = new Terminal({ fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--mono"), fontSize: 13, cursorBlink: true, theme: termTheme(), scrollback: 5000 });
  const fit = new FitAddon.FitAddon(); term.loadAddon(fit);
  const el = document.createElement("div"); el.className = "xterm-host";
  const id = await mb.termOpen(S.cur, 80, 24);
  term.onData((d) => mb.termWrite(id, d)); term.onResize(({ cols, rows }) => mb.termResize(id, cols, rows));
  const URL_RE = /(?:https?:\/\/|(?<![\w/.:-])(?=(?:localhost|127\.0\.0\.1):\d))[^\s"'<>)]+/g;
  term.registerLinkProvider({ provideLinks(y, cb) {
    const text = term.buffer.active.getLine(y - 1)?.translateToString(true) || "", out = [];
    for (const m of text.matchAll(URL_RE)) out.push({ range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } }, text: m[0], activate: (_e, u) => openBrowserAt(/^https?:/.test(u) ? u : "http://" + u) });
    cb(out.length ? out : undefined);
  } });
  const t = { id, term, fit, el, opened: false, title: `shell ${S.terms.length + 1}` };
  S.terms.push(t); S.termCur = S.terms.length - 1; S.ui.term = true; render();
}
function closeTerm(i) {
  const t = S.terms[i]; if (!t) return;
  mb.termClose(t.id); t.term.dispose(); S.terms.splice(i, 1); S.termCur = Math.max(0, Math.min(S.termCur, S.terms.length - 1));
  if (!S.terms.length) S.ui.term = false; render();
}
function termPanel() {
  if (!S.terms.length) setTimeout(newTerm);
  return `<div class="termpanel"><div class="row termtabs">${S.terms.map((t, i) => `<div class="tab ${i === S.termCur ? "on" : ""}" data-act="term-tab" data-i="${i}">${icon("command-line")}<span>${esc(t.title)}</span><span class="x" data-act="term-close" data-i="${i}">${icon("x-mark")}</span></div>`).join("")}${btn("ghost icon", "term-new", "", { icon: "plus", title: "New shell" })}<span class="grow"></span>${btn("ghost icon", "toggle-term", "", { icon: "x-mark", title: "Hide terminal" })}</div><div class="termslot" data-keep="1"></div></div>`;
}
function attachTerm() {
  const slot = document.querySelector(".termslot"), t = S.terms[S.termCur];
  if (!slot || !t) return;
  if (t.el.parentNode !== slot) { slot.replaceChildren(t.el); }
  if (!t.opened) { t.term.open(t.el); t.opened = true; }
  requestAnimationFrame(() => { try { t.fit.fit(); } catch {} });
}
mb.onTermData((id, d) => {
  S.terms.find((t) => t.id === id)?.term.write(d);
  // A server started from "Run" prints its address: show the result in the built-in browser, once.
  if (S.autoOpen) { const m = d.match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?[^\s\x1b"'<>)]*/); if (m) { S.autoOpen = false; openBrowserAt(m[0].replace("0.0.0.0", "localhost")); } }
});
mb.onTermExit((id) => { const i = S.terms.findIndex((t) => t.id === id); if (i >= 0) { S.terms[i].term.dispose(); S.terms.splice(i, 1); S.termCur = Math.max(0, Math.min(S.termCur, S.terms.length - 1)); if (!S.terms.length) S.ui.term = false; schedule(); } });
function runInTerminal(code) {
  S.autoOpen = true; setTimeout(() => (S.autoOpen = false), 20000);
  if (!S.ui.term || !S.terms.length) { S.ui.term = true; newTerm().then(() => mb.termWrite(S.terms.at(-1).id, code.replace(/\n?$/, "\n"))); return; }
  mb.termWrite(S.terms[S.termCur].id, code.replace(/\n?$/, "\n"));
}

// ---- shared view (teammates see the runner's terminal and browser) ------------------------------------------------------------------
function fetchLive(s) {
  if (s.liveBusy) return; s.liveBusy = true;
  mb.liveGet(s.j.id).then((r) => { s.live = r; s.liveV = r.v; schedule(); }).catch(() => {}).finally(() => (s.liveBusy = false));
}
function livePanel(s) {
  const l = s.live, on = s.room.live > 0, tab = S.liveTab || "term";
  const body = !on ? `<div class="faint" style="padding:16px;font-size:12px">Nothing is shared right now.</div>`
    : tab === "browser" ? (l?.shot ? `<div class="liveshot"><div class="liveurl trunc">${esc(l.title || l.url)}<span class="faint"> ${esc(l.url)}</span></div><img src="${esc(l.shot)}" alt=""></div>` : `<div class="faint" style="padding:16px;font-size:12px">No page is open.</div>`)
    : `<div class="liveterm" data-keep="1"></div>`;
  return `<div class="livepanel"><div class="row termtabs"><div class="tab ${tab === "term" ? "on" : ""}" data-act="live-tab" data-tab="term">${icon("command-line")}<span>Terminal</span></div><div class="tab ${tab === "browser" ? "on" : ""}" data-act="live-tab" data-tab="browser">${icon("globe-alt")}<span>Browser</span></div><span class="faint" style="font-size:11px;padding-left:8px">read-only</span><span class="grow"></span>${btn("ghost icon", "toggle-live", "", { icon: "x-mark", title: "Hide" })}</div>${body}</div>`;
}
function attachLive() {
  const slot = document.querySelector(".liveterm"), s = sess();
  if (!slot || !s) { if (S.liveTerm) { S.liveTerm.dispose(); S.liveTerm = null; S.liveText = null; } return; }
  if (!S.liveTerm || S.liveTerm.element?.parentNode !== slot) {
    S.liveTerm?.dispose();
    S.liveTerm = new Terminal({ fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--mono"), fontSize: 12, disableStdin: true, cursorBlink: false, theme: termTheme(), scrollback: 2000 });
    S.liveFit = new FitAddon.FitAddon(); S.liveTerm.loadAddon(S.liveFit); S.liveTerm.open(slot); S.liveText = null;
    new ResizeObserver(() => { try { S.liveFit.fit(); } catch {} }).observe(slot);
  }
  const text = s.live?.term || "";
  if (text !== S.liveText) { S.liveText = text; S.liveTerm.reset(); S.liveTerm.write(text); S.liveTerm.scrollToBottom(); }
  requestAnimationFrame(() => { try { S.liveFit.fit(); } catch {} });
}

// ---- browser -------------------------------------------------------------------------------------------------------------------------
function browserPane() {
  const b = S.browser;
  return `<div class="browserpane"><div class="row" style="gap:4px;padding:6px 8px;border-bottom:1px solid var(--border)">
    ${btn("ghost icon", "br-back", "", { icon: "arrow-left", dis: !b.back })}${btn("ghost icon", "br-forward", "", { icon: "arrow-right", dis: !b.forward })}${btn("ghost icon", "br-reload", "", { icon: "arrow-path" })}
    <input class="input" id="br-url" data-bind="brurl" value="${esc(S.browser.input !== "" ? S.browser.input : b.url)}" placeholder="Search or enter address" autocomplete="off" style="height:30px">
    ${btn("ghost icon", "br-external", "", { icon: "link", title: "Open in your browser" })}${btn("ghost icon", "toggle-browser", "", { icon: "x-mark", title: "Close" })}</div><div class="browserslot" data-keep="1"></div></div>`;
}
function openBrowserAt(url) { S.ui.browser = true; S.browser.input = ""; render(); mb.browserOpen(url); }
mb.onBrowser((st) => { Object.assign(S.browser, st); if (document.activeElement?.id !== "br-url") { S.browser.input = ""; schedule(); } });
let boundsRO = null;
function syncBrowser() {
  const slot = document.querySelector(".browserslot"), covered = !!S.popup;
  if (!slot || !S.ui.browser || !S.cur) { mb.browserVisible(false); return; }
  const send = () => { const r = slot.getBoundingClientRect(); mb.browserBounds({ x: r.x, y: r.y, width: r.width, height: r.height }); };
  send(); mb.browserVisible(!covered);
  boundsRO?.disconnect(); boundsRO = new ResizeObserver(send); boundsRO.observe(slot);
}

// ---- model, controls -----------------------------------------------------------------------------------------------------------------
function modelLabel(a) {
  const c = S.cfg[a]; if (!c) return "Default model";
  const o = (S.modelOpts[a] || []).find((x) => x.slug === c.model);
  return c.model ? o?.label || c.model : "Default model";
}
async function loadCfg(a) { S.cfg[a] = await mb.modelsSettings(a); }
async function setCfg(a, patch) { S.cfg[a] = await mb.modelsUpdate(a, patch); render(); }

// ---- popups --------------------------------------------------------------------------------------------------------------------------
const spark = (days) => { const m = Math.max(1, ...days); return `<div class="spark">${days.map((d) => `<i style="height:${Math.max(3, (d / m) * 100)}%"></i>`).join("")}</div>`; };
const lastDays = (p, n, now) => { const today = Math.floor(now / 86400000), out = []; for (let d = today - n + 1; d <= today; d++) { const t = p.days[d]; out.push(t ? t.input + t.output : 0); } return out; };
const spanSum = (p, n, now) => { const today = Math.floor(now / 86400000), tot = { req: 0, tokens: 0 }; for (let d = today - n + 1; d <= today; d++) { const t = p.days[d]; if (t) { tot.req += t.req; tot.tokens += t.input + t.cached + t.output; } } return tot; };
const barRow = (name, pct, note) => { const c = pct >= 90 ? "var(--danger)" : pct >= 75 ? "var(--warn)" : "var(--accent)"; return `<div class="col" style="gap:4px"><div class="row" style="justify-content:space-between;font-size:12px"><span>${esc(name)}</span><span class="muted">${Math.round(pct)}% used</span></div><div class="bar5 big"><i style="width:${Math.max(2, Math.min(100, pct))}%;--c:${c}"></i></div><div class="faint" style="font-size:11px">${esc(note)}</div></div>`; };
const stat = (l, v) => `<div class="col" style="gap:2px"><div class="muted" style="font-size:11px">${esc(l)}</div><div style="font-size:15px;font-weight:600">${esc(String(v))}</div></div>`;
const fmtSpan = (s) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
const resetsIn = (ts) => { const s = ts - Date.now() / 1000; return s <= 0 ? "resetting" : `resets in ${fmtSpan(Math.floor(s))}`; };

const tile = (label, value, sub = "") => `<div class="tile"><div class="tl">${esc(label)}</div><div class="tv">${esc(String(value))}</div>${sub ? `<div class="ts">${esc(sub)}</div>` : ""}</div>`;
const limitRow = (l) => { const pct = Math.max(0, Math.min(100, l.pct)), c = pct >= 90 ? "var(--danger)" : pct >= 75 ? "var(--warn)" : "var(--accent)"; return `<div class="lim"><div class="row" style="justify-content:space-between;gap:8px"><span>${esc(l.name)} limit</span><b style="color:${c}">${Math.round(l.pct)}%</b></div><div class="bar5 big"><i style="width:${Math.max(2, pct)}%;--c:${c}"></i></div><div class="faint" style="font-size:11px">${esc(resetsIn(l.resets))}</div></div>`; };
const DAY = ["S", "M", "T", "W", "T", "F", "S"];
function chart(p, now) {
  const today = Math.floor(now / 86400000), vals = [];
  for (let d = today - 13; d <= today; d++) { const t = p.days[d]; vals.push([d, t ? t.input + t.output : 0, t ? t.req : 0]); }
  const m = Math.max(1, ...vals.map((v) => v[1]));
  return `<div class="chart">${vals.map(([d, v, req]) => `<div class="cb${d === today ? " today" : ""}" title="${new Date(d * 86400000).toUTCString().slice(0, 11)} · ${fmtTokens(v)} tokens · ${req} requests"><i style="height:${Math.max(2, (v / m) * 100)}%"></i><span>${DAY[new Date(d * 86400000).getUTCDay()]}</span></div>`).join("")}</div>`;
}
function usagePopup(s, wrap) {
  const st = s?.stats, now = Date.now(), rep = S.usageRep, tab = S.usageTab && AGENTS.includes(S.usageTab) ? S.usageTab : s?.j.agent || "claude";
  let session = "";
  if (st) {
    const people = Object.entries(s.byPerson), total = Math.max(1, ...people.map(([, p]) => p.tokens));
    session = `<section class="usec"><div class="uh"><b>This session</b><span class="faint">${capital(s.j.agent)}</span></div>
      <div class="tiles">${tile("Cost", st.hasCost ? `$${st.cost.toFixed(2)}` : "n/a", st.hasCost ? "reported by the agent" : "not reported")}${tile("Tokens", fmtTokens(st.input + st.output), `${fmtTokens(st.input)} in · ${fmtTokens(st.output)} out`)}${tile("Cached", fmtTokens(st.cached), "re-read, cheaper")}${tile("Runs", st.runs, st.ms ? `${fmtSpan(Math.floor(st.ms / 1000))} of agent time` : "")}</div>
      ${st.limits.length ? `<div class="lims">${st.limits.map(limitRow).join("")}</div>` : ""}
      ${people.length ? `<div class="ppl"><div class="label">By person</div>${people.map(([n, p]) => `<div class="prow"><span class="trunc">${esc(n.replace(/ \(owner\)$/, ""))}</span><div class="bar5 big"><i style="width:${Math.max(3, (p.tokens / total) * 100)}%;--c:var(--accent)"></i></div><span class="muted">${fmtTokens(p.tokens)}${p.cost ? ` · $${p.cost.toFixed(2)}` : ""}</span></div>`).join("")}</div>` : ""}</section>`;
  }
  const p = rep?.[tab], w = p && spanSum(p, 7, now), m = p && spanSum(p, 30, now);
  const agentSec = `<section class="usec"><div class="uh"><b>Across everything on this computer</b><span class="faint">${p ? `${p.files} logs read` : ""}</span></div>
    ${seg("usage-tab", AGENTS.map((a) => [a, capital(a)]), tab)}
    ${p ? `<div class="tiles three">${tile("Last 7 days", fmtTokens(w.tokens), `${w.req} requests`)}${tile("Last 30 days", fmtTokens(m.tokens), `${m.req} requests`)}${tile("Daily average", fmtTokens(Math.round(m.tokens / 30)), "over 30 days")}</div>${chart(p, now)}${(p.limits || []).length ? `<div class="lims">${p.limits.map(limitRow).join("")}</div>` : ""}`
      : `<div class="muted" style="padding:16px 0">${S.scanning ? "Reading your agents' logs…" : "No usage found yet."}</div>`}</section>`;
  const b = S.budget;
  const budget = `<section class="usec"><div class="uh"><b>Spend limit per session</b></div><div class="row" style="gap:12px;flex-wrap:wrap"><div class="muted grow" style="font-size:12px;min-width:220px">Warns when a session reaches the limit, or stops the agent. 0 means no limit.</div>${seg("budget-unit", [["usd", "Dollars"], ["pct", "% of plan"]], b.percent ? "pct" : "usd")}<input class="input" id="budget-limit" data-bind="budgetLimit" value="${b.limit || ""}" placeholder="0" style="width:90px;height:32px"></div>
    <label class="row" style="gap:8px;font-size:13px;cursor:pointer"><input type="checkbox" data-act="budget-stop" ${b.stop ? "checked" : ""}> Stop the agent at the limit</label></section>`;
  return wrap(760, `<div class="uhead"><b style="font:700 20px var(--display)">Usage</b><span class="grow"></span>${btn("quiet", "usage-rescan", S.scanning ? "Reading logs…" : "Refresh", { dis: S.scanning, style: "height:30px" })}${btn("ghost icon", "popup-close-btn", "", { icon: "x-mark", title: "Close" })}</div><div class="ubody">${session}${agentSec}${budget}</div>`);
}

function toolsPopup(s, wrap) {
  const cat = s.localCat || s.catalog || { commands: [], tools: [], plugins: [], mcp: [] };
  const tabs = [["commands", `Commands (${cat.commands.length})`], ["tools", `Tools (${cat.tools.length})`], ["plugins", `Plugins (${cat.plugins.length})`], ["mcp", `MCP (${cat.mcp.length})`]];
  const q = (S.toolsQ || "").toLowerCase();
  let rows = "";
  if (S.toolsTab === "commands") rows = cat.commands.filter((c) => !q || c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)).map((c) => `<div class="trow" data-act="use-command" data-name="${esc(c.name)}"><span style="font:12px var(--mono);color:var(--accent)">${esc(c.name)}</span><span class="muted trunc grow" style="font-size:12px">${esc(c.desc)}</span><span class="faint" style="font-size:11px">${esc(c.source)}</span></div>`).join("");
  else if (S.toolsTab === "tools") { let g = ""; rows = cat.tools.filter((t) => !q || t.name.toLowerCase().includes(q)).map((t) => { const h = t.group !== g ? `<div class="label" style="padding:8px 0 2px">${esc(t.group)}</div>` : ""; g = t.group; return `${h}<div class="trow"><span style="font:12px var(--mono)">${esc(t.name)}</span></div>`; }).join(""); }
  else if (S.toolsTab === "plugins") rows = cat.plugins.map((p) => `<div class="trow"><span>${esc(p.name)}</span><span class="faint">${esc(p.version)}</span></div>`).join("");
  else rows = cat.mcp.map((m) => `<div class="trow"><span>${esc(m.name)}</span><span class="faint">${esc(m.status)}</span></div>`).join("");
  const note = !cat.commands.length && !cat.tools.length ? `<div class="muted" style="padding:8px 0;font-size:13px">${s.catalogLoading ? "Asking the agent what it can do…" : "Nothing listed yet."}</div>` : "";
  return wrap(560, `<div class="pad"><div class="row"><b class="grow" style="font:600 18px var(--display)">Commands & tools</b>${s.catalog?.access ? `<span class="role">${esc(levelNameOf(s.catalog.access))}</span>` : ""}</div>
    ${seg("tools-tab", tabs, S.toolsTab)}<input class="input" id="toolsq" data-bind="toolsQ" value="${esc(S.toolsQ)}" placeholder="Filter" autocomplete="off" style="height:32px"><div class="tlist">${note}${rows}</div></div>`);
}
const levelNameOf = (k) => (LEVELS.find(([x]) => x === k) || [, "Files only"])[1];

function modelPopup(s, wrap) {
  const a = s.j.agent, c = S.cfg[a] || {}, opts = S.modelOpts[a];
  const cur = (opts || []).find((o) => o.slug === c.model);
  const levels = cur?.efforts?.length ? cur.efforts : (opts && opts[0]?.efforts) || [];
  return wrap(340, `<div class="pad"><div class="label">Model</div><div class="tlist" style="max-height:260px"><div class="theme-item ${!c.model ? "on" : ""}" data-act="set-model" data-slug="" style="margin:0">Default (the agent's own)</div>
    ${opts ? opts.map((o) => `<div class="theme-item ${o.slug === c.model ? "on" : ""}" data-act="set-model" data-slug="${esc(o.slug)}" style="margin:0"><span class="grow">${esc(o.label)}</span>${o.window ? `<span class="faint" style="font-size:11px">${fmtTokens(o.window)}</span>` : ""}</div>`).join("") : `<div class="muted" style="padding:8px">Loading…</div>`}</div>
    ${levels.length ? `<div class="label" style="padding-top:8px">Reasoning effort</div>${seg("effort", [["", "Default"], ...levels.map((l) => [l, l])], c.effort || "")}` : ""}</div>`);
}

function controlsPopup(s, wrap) {
  const a = s.j.agent, c = S.cfg[a] || { dirs: [], notes: "", timeout: 10, turns: 0, plan: false };
  return wrap(420, `<div class="pad" style="gap:12px"><b style="font:600 16px var(--display)">${capital(a)} controls</b>
    <div class="col" style="gap:6px"><div class="label">Agent access</div>${seg("sess-access", LEVELS, s.access)}<div class="muted" style="font-size:12px">${levelNote(s.access)}</div></div>
    <div class="hr"></div><div class="col" style="gap:10px"><div class="label">Agent output</div>
      <div class="col" style="gap:4px"><div style="font-size:13px;font-weight:500">Scrolling</div>${seg("pref-scroll", [["auto", "Automatic"], ["manual", "Manual"]], S.prefs.autoScroll ? "auto" : "manual")}<div class="muted" style="font-size:12px">Automatic follows the agent as it writes. Manual stays where you scrolled.</div></div>
      <div class="col" style="gap:4px"><div style="font-size:13px;font-weight:500">File changes</div>${seg("pref-review", [["auto", "Automatic"], ["manual", "Manual review"]], S.prefs.review)}<div class="muted" style="font-size:12px">Manual holds the next prompt until you Keep all or Undo all.</div></div></div>
    ${s.j.role === "owner" && s.j.mode === "host" ? `<div class="hr"></div><label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" data-act="pref-auto-approve" ${S.prefs.autoApprove ? "checked" : ""}><span><b style="font-size:13px">Auto-approve teammates</b><div class="muted" style="font-size:12px">Teammates' prompts run without waiting for you.</div></span></label>` : ""}
    ${a === "claude" ? `<label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" data-act="cfg-fallback" ${c.fallback !== false ? "checked" : ""}><span><b style="font-size:13px">Fall back to a smaller model</b><div class="muted" style="font-size:12px">When the chosen model is busy or unavailable, carry on with a smaller one instead of failing.</div></span></label>` : ""}
    ${a === "codex" ? `<div class="field"><div class="label">Codex profile (from config.toml, optional)</div><input class="input" data-bind="cfgProfile" value="${esc(c.profile || "")}" style="height:32px" placeholder="default"></div>` : ""}
    <div class="row" style="gap:12px">${a === "claude" ? `<div class="field grow"><div class="label">Max turns (0 = no limit)</div><input class="input" data-bind="cfgTurns" value="${c.turns || 0}" style="height:32px"></div>` : ""}<div class="field grow"><div class="label">Time limit (minutes)</div><input class="input" data-bind="cfgTimeout" value="${c.timeout}" style="height:32px"></div></div>
    <div class="col" style="gap:6px"><div class="label">Extra folders the agent may see</div>${c.dirs.map((d, i) => `<div class="row" style="gap:8px"><span class="trunc grow" style="font:12px var(--mono)">${esc(d)}</span><span class="x" data-act="cfg-dir-remove" data-i="${i}">${icon("x-mark")}</span></div>`).join("")}${btn("quiet", "cfg-dir-add", "Add folder", { style: "align-self:flex-start" })}</div>
    <div class="field"><div class="label">Standing instructions (added to every prompt)</div><textarea class="input" data-bind="cfgNotes" rows="3" style="height:auto;padding:8px 12px;resize:vertical">${esc(c.notes)}</textarea></div>
    <div class="faint" style="font-size:11px">Takes effect on the next prompt.</div></div>`);
}

function gitPopup(s, wrap) {
  const g = S.git, st = g.st;
  const files = st ? st.files.map(([c, p]) => `<div class="row" style="gap:12px;font:12px var(--mono)"><b style="width:20px;color:${c.includes("?") || c.includes("A") ? "var(--ok)" : c.includes("D") ? "var(--danger)" : "var(--warn)"}">${esc(c)}</b><span class="trunc">${esc(p)}</span></div>`).join("") : "";
  return wrap(520, `<div class="pad" style="gap:12px"><div class="row"><b class="grow" style="font:600 18px var(--display)">Git</b>${btn("quiet", "git-refresh", "Refresh", { dis: g.busy })}</div>
    ${st ? `<div class="row" style="gap:12px">${icon("code-bracket-square")}<b>${esc(st.branch)}</b>${st.upstream ? `<span class="muted" style="font-size:12px">${esc(st.upstream)}${st.ahead ? ` · ${st.ahead} ahead` : ""}${st.behind ? ` · ${st.behind} behind` : ""}</span>` : `<span class="faint" style="font-size:12px">no upstream</span>`}</div>
      <div class="col tlist" style="gap:4px;max-height:200px">${files || `<div class="muted" style="font-size:13px">Nothing to commit.</div>`}</div>
      <input class="input" id="gitmsg" data-bind="gitmsg" value="${esc(g.msg)}" placeholder="Commit message" autocomplete="off">
      <div class="row" style="gap:8px;flex-wrap:wrap">${btn("primary", "git-commit", "Commit all", { dis: g.busy || !st.files.length })}${btn("quiet", "git-commit-push", "Commit and push", { dis: g.busy || !st.files.length })}${btn("quiet", "git-push", "Push", { dis: g.busy })}</div>` : `<div class="muted">${g.busy ? "Reading the repository…" : "This folder is not a git repository."}</div>`}
    ${g.note ? `<div style="font-size:12px;color:${g.note.startsWith("!") ? "var(--danger)" : "var(--muted)"}">${esc(g.note.replace(/^!/, ""))}</div>` : ""}</div>`);
}

function promptsPopup(s, wrap) {
  return wrap(420, `<div class="pad" style="gap:12px"><b style="font:600 16px var(--display)">Saved prompts</b><div class="muted" style="font-size:12px">Templates may use {{clipboard}} and {{folder}}.</div>
    <div class="tlist" style="max-height:240px">${S.prompts.length ? S.prompts.map((p, i) => `<div class="trow" style="gap:8px"><span class="grow col" style="min-width:0"><b style="font-size:13px">${esc(p.name)}</b><span class="muted trunc" style="font-size:12px">${esc(p.text)}</span></span>${btn("quiet", "use-prompt", "Use", { data: ` data-i="${i}"`, style: "height:26px" })}<span class="x" data-act="delete-prompt" data-i="${i}">${icon("trash")}</span></div>`).join("") : `<div class="faint" style="font-size:12px;padding:8px 0">Nothing saved yet.</div>`}</div>
    <div class="hr"></div><div class="label">Save what is in the prompt box</div><div class="row" style="gap:8px"><input class="input grow" id="newprompt" data-bind="newPrompt" value="${esc(S.newPrompt)}" placeholder="Name" autocomplete="off" style="height:32px">${btn("primary", "save-prompt", "Save", { dis: !s.draft.trim() })}</div></div>`);
}

function paletteItems(s) {
  const it = [];
  const add = (label, hint, fn) => it.push({ label, hint, fn });
  add("Go to sessions", "Home", () => acts.home());
  add("Start a session", "", () => { S.cur = null; S.homeTab = "start"; });
  add("Join a session", "", () => { S.cur = null; S.homeTab = "join"; });
  if (s) {
    for (const id of S.tabs) if (id !== S.cur) add(`Switch to ${tabTitle(id)}`, "Tab", () => { S.cur = id; });
    for (const id of S.tabs) if (id !== S.cur) add(`Split with ${tabTitle(id)}`, "Side by side", () => { S.ui.split = id; });
    if (S.ui.split) add("Close split", "", () => { S.ui.split = null; });
    add("Close this tab", "", () => { acts["close-tab"]({ sid: S.cur }, { stopPropagation() {} }); });
    if (runsHere(s)) { add("Toggle files", "", () => { S.ui.files = !S.ui.files; }); add("Toggle terminal", "", () => { S.ui.term = !S.ui.term; }); add("Toggle browser", "", () => { S.ui.browser = !S.ui.browser; if (S.ui.browser) mb.browserOpen(S.browser.url || "https://duckduckgo.com"); }); add("Git", "", () => acts["popup-git"]()); add("Choose working folder", "", () => acts["pick-folder"]()); if (s.undoable) add("Undo last run", "", () => acts["undo-last"]()); }
    add("Find in chat", "", () => { S.ui.find = true; });
    add("Commands & tools", "", () => { S.popup = "tools"; openTools(); });
    add("Usage", "", () => { S.popup = "usage"; scanUsage(); });
    if (s.busy) add("Stop the agent", "", () => mb.stop(S.cur));
    for (const p of S.prompts) add(`Use prompt: ${p.name}`, "Saved prompt", () => acts["use-prompt"]({ i: S.prompts.indexOf(p) }));
  }
  add("Theme", "", () => { S.popup = "theme"; });
  const q = (S.pal.q || "").toLowerCase();
  return it.filter((x) => !q || x.label.toLowerCase().includes(q));
}
function palettePopup(s, wrap) {
  const items = paletteItems(s), sel = Math.min(S.pal.sel, Math.max(0, items.length - 1));
  return `<div class="pop-back" data-act="popup-close" style="align-items:flex-start;padding-top:12vh"><div class="pop" style="--w:520px" data-stop data-scroll="pop-palette"><div class="pad" style="padding-bottom:4px"><input class="input" id="palq" data-bind="palq" value="${esc(S.pal.q)}" placeholder="Type a command" autocomplete="off"></div>
    <div class="tlist" style="max-height:340px;padding:0 4px 4px">${items.map((x, i) => `<div class="theme-item ${i === sel ? "on" : ""}" data-act="pal-run" data-i="${i}" style="margin:0"><span class="grow">${esc(x.label)}</span><span class="faint" style="font-size:11px">${esc(x.hint)}</span></div>`).join("") || `<div class="faint" style="padding:8px">No match.</div>`}</div></div></div>`;
}

function popupMore(p, s, wrap) {
  if (p === "palette") return palettePopup(s, wrap);
  if (p === "usage") return usagePopup(s, wrap);
  if (!s) return "";
  if (p === "tools") return toolsPopup(s, wrap);
  if (p === "model") return modelPopup(s, wrap);
  if (p === "controls") return controlsPopup(s, wrap);
  if (p === "git") return gitPopup(s, wrap);
  if (p === "prompts") return promptsPopup(s, wrap);
  return "";
}

async function scanUsage() { if (S.scanning) return; S.scanning = true; render(); try { S.usageRep = await mb.usageScan(); } catch (e) { S.err = errMsg(e); } S.scanning = false; render(); }
async function openTools() {
  const s = sess(); if (!s || s.localCat || !(runsHere(s) || s.j.role === "owner")) return;
  s.catalogLoading = true; render();
  try { s.localCat = await mb.catalog(s.j.id); } catch {} s.catalogLoading = false; render();
}
async function gitRun(fn, note = "") {
  S.git.busy = true; S.git.note = ""; render();
  try { S.git.st = await fn(); S.git.note = note; } catch (e) { S.git.note = "!" + errMsg(e); }
  S.git.busy = false; render();
}

// ---- hooks called by renderer.js -----------------------------------------------------------------------------------------------------
function afterRender() {
  attachTerm(); syncBrowser(); attachLive();
  if (S.ui.scrollHit) { S.ui.scrollHit = false; document.querySelector(".hit.cur")?.scrollIntoView({ block: "center" }); }
  const e = document.getElementById("editor"); if (e && S.files.ed && e.value !== S.files.ed.text) e.value = S.files.ed.text;
  const pal = document.getElementById("palq"); if (pal && !pal.dataset.f) { pal.dataset.f = 1; pal.focus(); }
}
/** Inputs that live in panels: true means handled, no state write needed in renderer.js. */
function bindHook(key, v) {
  const s = sess(), a = s?.j.agent;
  switch (key) {
    case "edText": if (S.files.ed) { S.files.ed.text = v; S.files.ed.msg = ""; } return true;
    case "findq": S.ui.findQ = v; S.ui.findAt = 0; S.ui.scrollHit = true; schedule(); return true;
    case "brurl": S.browser.input = v; return true;
    case "gitmsg": S.git.msg = v; return true;
    case "palq": S.pal.q = v; S.pal.sel = 0; schedule(); return true;
    case "toolsQ": S.toolsQ = v; schedule(); return true;
    case "newPrompt": S.newPrompt = v; return true;
    case "budgetLimit": S.budget.limit = Math.max(0, parseFloat(v) || 0); mb.budgetSet(S.budget); syncCaps(); return true;
    case "cfgTurns": if (a) mb.modelsUpdate(a, { turns: parseInt(v, 10) || 0 }).then((c) => (S.cfg[a] = c)); return true;
    case "cfgTimeout": if (a) mb.modelsUpdate(a, { timeout: parseInt(v, 10) || 10 }).then((c) => (S.cfg[a] = c)); return true;
    case "cfgProfile": if (a) mb.modelsUpdate(a, { profile: v }).then((c) => (S.cfg[a] = c)); return true;
    case "cfgNotes": if (a) mb.modelsUpdate(a, { notes: v }).then((c) => (S.cfg[a] = c)); return true;
  }
  return false;
}
function notify(title, body) { try { new Notification(title, { body }); } catch {} }
async function refreshReview(sid) {
  const s = S.sessions.get(sid); if (!s) return;
  try { s.canReview = new Set(await mb.undoPaths(sid)); s.undoable = await mb.undoHas(sid); } catch {}
  schedule();
}
function persistIndex(sid) {
  const s = S.sessions.get(sid); if (!s) return;
  S.index[sid] = sessText(s).slice(-40000); mb.indexSet(S.index);
}
/** Extra per-event work: usage attribution, budget, review state, notifications, search index, carry-over. */
function onEventExtra(sid, s, e) {
  switch (e.type) {
    case "proposal": autoApprove(s); break;
    case "user": s.lastWho = e.who || ""; s.runStart = Date.now(); break;
    case "usage": if (e.usage) {
      setTimeout(() => syncCap(s));
      const who = s.lastWho || "Unknown", p = (s.byPerson[who] ||= { runs: 0, tokens: 0, cost: 0 });
      p.runs++; p.tokens += (e.usage.input || 0) + (e.usage.output || 0); p.cost += e.usage.cost || 0;
      const st = s.stats, pct = st.limits.length ? Math.max(...st.limits.map((l) => l.pct)) : null;
      if (extrasExceeded(st.hasCost ? st.cost : null, pct) && !s.warned) {
        s.warned = true; const b = S.budget;
        S.err = b.stop ? `Budget reached (${b.percent ? b.limit + "%" : "$" + b.limit.toFixed(2)}). Prompts are blocked until you raise the limit in Usage.` : `Budget warning: this session has reached ${b.percent ? b.limit + "%" : "$" + b.limit.toFixed(2)}.`;
        if (b.stop) { mb.stop(sid); s.queue = []; } if (!S.focused) notify("manybots budget", S.err);
      }
    } break;
    case "files": refreshReview(sid); break;
    case "catalog": s.catalog = e.catalog; break;
    case "done": case "error":
      refreshReview(sid); persistIndex(sid); autoApprove(s);
      if (s.runStart && Date.now() - s.runStart > 4000 && (!S.focused || sid !== S.cur)) notify("manybots", e.type === "error" ? `${capital(s.j.agent)} hit an error: ${e.text || ""}` : `${capital(s.j.agent)} finished`);
      s.runStart = 0; break;
    case "archive": persistIndex(sid); break;
    case "carry":
      // The host started a new session and carried the old one's guests over: this invite is for us if it names our member id.
      if (s.j.role !== "owner" && e.target === s.j.mid && e.text && e.ts && Date.now() - e.ts < 120000) {
        mb.join(`manybots://join/${e.text}`, S.acct.name).then((j) => openJoined(j)).catch(() => {});
        s.lines.push({ k: "note", text: `${e.who || "The host"} started a new session. Joining…` });
      } break;
  }
}
const extrasExceeded = (cost, pct) => { const b = S.budget, u = b.percent ? pct : cost; return b.limit > 0 && u != null && u >= b.limit; };
/** With a dollar limit that stops prompts, Claude gets what is left of it as its own hard cap for the next run. */
function syncCap(s) {
  const b = S.budget, left = b.stop && !b.percent && b.limit > 0 ? Math.max(0.01, +(b.limit - (s.stats.hasCost ? s.stats.cost : 0)).toFixed(4)) : 0;
  mb.setCap(s.j.id, left).catch(() => {});
}
const syncCaps = () => S.sessions.forEach(syncCap);
/** Called when a session tab opens. */
function onOpen(s) {
  const a = s.j.agent;
  loadCfg(a).then(schedule);
  if (s.j.role !== "viewer") mb.catalog(s.j.id).then((c) => { s.localCat = c; schedule(); }).catch(() => {});
  refreshReview(s.j.id);
  mb.setPerm(s.j.id, s.perm).catch(() => {}); syncCap(s);
  autoApprove(s);
}

// Slash / skill picker and @-people picker.
function suggestions(s) {
  const t = s.draft, sigil = s.j.agent === "codex" ? "$" : "/";
  // The word being typed: a command when it starts with the sigil, so several can sit in one message.
  const word = t.match(/(?:^|\s)([^\s]*)$/)[1];
  if (word.startsWith(sigil) && !word.slice(1).includes(sigil)) {
    const cat = s.localCat || s.catalog, q = word.toLowerCase();
    return (cat?.commands || []).filter((c) => c.name.toLowerCase().includes(q)).sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1)).slice(0, 7).map((c) => [c.name, c.desc]);
  }
  const m = t.match(/(?:^|\s)@([A-Za-z0-9_]*)$/); if (!m) return [];
  const q = m[1].toLowerCase();
  return people(s).filter((p) => p.toLowerCase().startsWith(q) && p.toLowerCase() !== q).slice(0, 6).map((p) => [`@${p}`, p === s.j.agent ? "the agent" : "teammate"]);
}


// ---- teammates' prompts, agent actions, link clocks ----------------------------------------------------------------------------------
const approve = (sid, p) => mb.control(sid, "approve", p.mid, p.id).catch((e) => { S.err = errMsg(e); schedule(); });
/** Owner has auto-approve on: run teammates' prompts as they arrive, one at a time (the agent runs one prompt at once). */
function autoApprove(s) {
  if (!S.prefs.autoApprove || s.j.role !== "owner" || s.j.mode !== "host" || s.archived || s.busy) return;
  const next = s.proposals.shift(); if (next) { s.pendingId = next.id; approve(s.j.id, next); }
}
const allowEntry = (d) => (d.tool === "Bash" && d.input.command ? `Bash(${d.input.command})` : d.tool);
const describeDenial = (d) => (d.tool === "Bash" ? `run \`${d.input.command || ""}\`` : d.input.file_path ? `${d.tool === "Write" ? "write" : "edit"} ${d.input.file_path}` : `use ${d.tool}`);
/** Claude is waiting for a yes or no on one action. Allow once, allow for the rest of the session, or deny. */
function askRow(s, l, readonly) {
  const what = describeDenial({ tool: l.tool, input: l.input || {} });
  const btns = (how, t, kind) => btn(kind, "perm-answer", t, { data: ` data-id="${esc(l.id)}" data-how="${how}"`, style: "height:28px" });
  const state = l.state === "ask" && !readonly ? `<div class="row" style="gap:8px">${btns("allow", "Allow", "primary")}${btns("always", "Always allow", "quiet")}${btns("deny", "Deny", "quiet")}</div>`
    : `<span class="faint" style="font:12px var(--ui)">${{ allowed: "Allowed", always: "Allowed for this session", denied: "Denied" }[l.state] || "Waiting for the owner"}</span>`;
  return `<div class="proposal" style="margin-left:40px"><b style="font:500 13px var(--ui)">${capital(s.j.agent)} wants to:</b><div class="muted" style="font:12px var(--mono)">${esc(what)}</div>${state}</div>`;
}
function approvalRow(s, l, i, readonly) {
  const list = l.denials.map((d) => `<div class="muted" style="font:12px var(--mono)">${esc(describeDenial(d))}</div>`).join("");
  const state = l.state === "ask" && !readonly ? `<div class="row" style="gap:8px">${btn("primary", "allow-actions", "Allow and continue", { data: ` data-i="${i}"`, style: "height:28px" })}${btn("quiet", "deny-actions", "Deny", { data: ` data-i="${i}"`, style: "height:28px" })}</div>` : `<span class="faint" style="font:12px var(--ui)">${l.state === "allowed" ? "Allowed" : l.state === "denied" ? "Denied" : "Waiting for the owner"}</span>`;
  return `<div class="proposal" style="margin-left:40px"><b style="font:500 13px var(--ui)">${capital(s.j.agent)} needs your OK to:</b>${list}${state}</div>`;
}
const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s % 60).padStart(2, "0")}`; };
const linkLine = (l, name) => (!l ? "" : !l.at ? `<div class="faint" style="font-size:11px">${name}: active until you revoke it</div>` : l.at > Date.now() ? `<div class="faint" style="font-size:11px">${name} expires in <span data-at="${l.at}" style="font-variant-numeric:tabular-nums;color:var(--fg)">${fmtClock(l.at - Date.now())}</span></div>` : `<div class="faint" style="font-size:11px">${name} has expired</div>`);
/** The soonest link that still counts down. Links set to "until revoked" have no clock. */
function soonest(s) { const live = Object.values(s.links || {}).filter((x) => x.at && x.at > Date.now()); return live.length ? Math.min(...live.map((x) => x.at)) : 0; }
function linkClock(s) {
  const at = soonest(s); if (!at) return "";
  return `<span class="linkclock" title="Teammate link expires" data-at="${at}">${icon("link")}<b>${fmtClock(at - Date.now())}</b></span>`;
}
/** Once a second: update clocks in place, and redraw once when one runs out. */
function tickClocks() {
  let expired = false;
  document.querySelectorAll("[data-at]").forEach((el) => {
    const left = +el.dataset.at - Date.now();
    if (left <= 0) expired = true; else { const b = el.querySelector("b"); if (b) b.textContent = fmtClock(left); else el.textContent = fmtClock(left); }
  });
  if (expired) render();
}
function setPref(k, v) {
  S.prefs[k] = v; mb.prefsSet(S.prefs);
  if (k === "autoApprove" && v) for (const s of S.sessions.values()) autoApprove(s);
  render();
}

// ---- actions -------------------------------------------------------------------------------------------------------------------------
const doSave = async () => {
  const ed = S.files.ed; if (!ed) return;
  try { await mb.filesWrite(S.cur, ed.path, ed.text); ed.orig = ed.text; ed.msg = "Saved"; } catch (e) { ed.msg = errMsg(e); }
  render();
};
Object.assign(acts, {
  "popup-close-btn": () => { S.popup = null; render(); },
  "pref-auto-approve": (d, ev) => setPref("autoApprove", ev.target.checked),
  "pref-set": (d) => setPref(d.key, d.value === "true" ? true : d.value === "false" ? false : d.value),
  "keep-all": async () => { const s = sess(); for (const p of [...s.canReview]) { await mb.undoKeep(S.cur, p); s.verdict[p] = true; } refreshReview(S.cur); render(); },
  "allow-actions": async (d) => {
    const s = sess(), l = s.lines[+d.i]; if (!l) return;
    const entries = l.denials.map(allowEntry); l.state = "allowed";
    try { await mb.allowTools(s.j.id, entries); await mb.prompt(s.j.id, `Approved. You may now: ${l.denials.map(describeDenial).join("; ")}. Continue with the task.`); } catch (e) { S.err = errMsg(e); }
    render();
  },
  "deny-actions": (d) => { const l = sess().lines[+d.i]; if (l) l.state = "denied"; render(); },
  "toggle-files": () => { S.ui.files = !S.ui.files; if (S.ui.files) resetFiles(); render(); },
  "toggle-term": () => { S.ui.term = !S.ui.term; render(); },
  "toggle-browser": () => { S.ui.browser = !S.ui.browser; if (S.ui.browser) mb.browserOpen(S.browser.url || "https://duckduckgo.com"); else mb.browserClose(); render(); },
  "popup-git": () => { S.popup = "git"; gitRun(() => mb.gitStatus(S.cur)); },
  "undo-last": async () => { try { const f = await mb.undoLast(S.cur); sess().lines.push({ k: "note", text: `Undid ${f.length} file${f.length === 1 ? "" : "s"}: ${f.join(", ")}` }); } catch (e) { S.err = errMsg(e); } refreshReview(S.cur); render(); },
  "split-off": () => { S.ui.split = null; render(); },
  attach: async () => { const s = sess(); try { s.attach.push(...(await mb.attach())); } catch (e) { S.err = errMsg(e); } render(); },
  unattach: (d) => { sess().attach.splice(+d.i, 1); render(); },
  "keep-file": async (d) => { const s = sess(); await mb.undoKeep(S.cur, d.path); s.verdict[d.path] = true; refreshReview(S.cur); render(); },
  "reject-file": async (d) => { const s = sess(); try { await mb.undoReject(S.cur, d.path); s.verdict[d.path] = false; } catch (e) { S.err = errMsg(e); } refreshReview(S.cur); render(); },
  "toggle-dir": (d) => { const e = S.files.expanded; e.has(d.path) ? e.delete(d.path) : (e.add(d.path), S.files.cache[d.path] || loadDir(d.path)); render(); },
  "open-file": (d) => openFile(d.path),
  "close-file": () => { const ed = S.files.ed; if (ed && ed.text !== ed.orig && !ed.discard) { ed.discard = true; return render(); } S.files.ed = null; render(); },
  "save-file": doSave,
  "files-refresh": () => { S.files.cache = {}; S.files.expanded.forEach((p) => loadDir(p)); },
  "term-tab": (d) => { S.termCur = +d.i; render(); },
  "term-close": (d, ev) => { ev.stopPropagation(); closeTerm(+d.i); },
  "term-new": () => newTerm(),
  "br-back": () => mb.browserNav("back"), "br-forward": () => mb.browserNav("forward"), "br-reload": () => mb.browserNav("reload"), "br-external": () => mb.browserNav("external"),
  "find-next": () => stepHit(1), "find-prev": () => stepHit(-1), "find-close": () => { S.ui.find = false; render(); },
  "copy-code": (d) => copy(d.code),
  // Run the project in this folder: a start command goes to the built-in terminal (its address then opens in the built-in browser), a plain page opens directly.
  "run-project": async () => {
    const s = sess(); if (!s || !runsHere(s)) return;
    try {
      const r = await mb.runDetect(s.j.id);
      if (!r) { S.err = "Nothing to run here yet: no package.json script, Python entry file or index.html in the working folder."; return render(); }
      S.err = "";
      if (r.preview) { S.ui.browser = true; S.browser.input = ""; render(); await mb.browserPreviewFile(s.j.id, r.preview); }
      else runInTerminal(r.cmd);
    } catch (e) { fail(e); }
  },
  "preview-code": (d) => { const s = sess(); if (s && runsHere(s)) { S.ui.browser = true; S.browser.input = ""; render(); mb.browserPreview(d.code).catch(fail); } else { S.err = "Only the machine running the agent has a browser here."; render(); } },
  "toggle-live": () => { S.ui.live = !S.ui.live; if (S.ui.live) fetchLive(sess()); render(); },
  "live-tab": (d) => { S.liveTab = d.tab; render(); },
  "run-code": (d) => { const s = sess(); if (s && runsHere(s)) runInTerminal(d.code); else S.err = "Only the machine running the agent has a terminal here."; render(); },
  "usage-rescan": () => { S.usageRep = null; scanUsage(); },
  "budget-unit": () => {},
  "budget-stop": (d, ev) => { S.budget.stop = ev.target.checked; mb.budgetSet(S.budget); syncCaps(); },
  "cfg-fallback": (d, ev) => setCfg(sess().j.agent, { fallback: ev.target.checked }),
  "cfg-dir-add": async () => { const a = sess().j.agent, f = await mb.pickFolder(null); if (f) setCfg(a, { dirs: [...(S.cfg[a]?.dirs || []), f] }); },
  "cfg-dir-remove": (d) => { const a = sess().j.agent; setCfg(a, { dirs: S.cfg[a].dirs.filter((_, i) => i !== +d.i) }); },
  "set-model": (d) => setCfg(sess().j.agent, { model: d.slug }),
  "use-command": (d) => { const s = sess(); s.draft = (s.draft && !/\s$/.test(s.draft) ? s.draft + " " : s.draft) + d.name + " "; S.popup = null; render(); document.getElementById("prompt")?.focus(); },
  "use-prompt": async (d) => {
    const s = sess(), p = S.prompts[+d.i]; if (!p) return;
    let clip = ""; try { clip = await navigator.clipboard.readText(); } catch {}
    s.draft = p.text.replaceAll("{{clipboard}}", clip).replaceAll("{{folder}}", s.folder || ""); S.popup = null; render(); document.getElementById("prompt")?.focus();
  },
  "delete-prompt": (d) => { S.prompts.splice(+d.i, 1); mb.promptsSet(S.prompts); render(); },
  "save-prompt": () => { const s = sess(), name = S.newPrompt.trim() || s.draft.trim().slice(0, 24); if (!s.draft.trim()) return; S.prompts.push({ name, text: s.draft.trim() }); mb.promptsSet(S.prompts); S.newPrompt = ""; render(); },
  "git-refresh": () => gitRun(() => mb.gitStatus(S.cur)),
  "git-commit": () => gitRun(async () => { const st = await mb.gitCommit(S.cur, S.git.msg); S.git.msg = ""; return st; }, "Committed."),
  "git-commit-push": () => gitRun(async () => { await mb.gitCommit(S.cur, S.git.msg); S.git.msg = ""; return mb.gitPush(S.cur); }, "Committed and pushed."),
  "git-push": () => gitRun(() => mb.gitPush(S.cur), "Pushed."),
  "pal-run": (d) => { const s = sess(), it = paletteItems(s)[+d.i]; S.popup = null; S.pal = { q: "", sel: 0 }; if (it) { it.fn(); } render(); },
});
// segmented controls owned by panels
const seg0 = acts.seg;
acts.seg = (d) => {
  const s = sess();
  if (d.id === "usage-tab") { S.usageTab = d.key; return render(); }
  if (d.id === "pref-review") return setPref("review", d.key);
  if (d.id === "pref-actions") return setPref("actions", d.key);
  if (d.id === "pref-scroll") return setPref("autoScroll", d.key === "auto");
  if (d.id === "budget-unit") { S.budget.percent = d.key === "pct"; mb.budgetSet(S.budget); syncCaps(); return render(); }
  if (d.id === "tools-tab") { S.toolsTab = d.key; return render(); }
  if (d.id === "effort" && s) return setCfg(s.j.agent, { effort: d.key });
  return seg0(d);
};
const popup0 = acts.popup;
acts.popup = (d) => {
  const s = sess();
  S.popup = d.name;
  if (d.name === "usage") scanUsage();
  if (d.name === "tools") openTools();
  if (d.name === "model" && s && !S.modelOpts[s.j.agent]) mb.modelsOptions(s.j.agent).then((o) => { S.modelOpts[s.j.agent] = o; render(); });
  if (d.name === "prompts") mb.promptsGet().then((p) => { S.prompts = p; render(); });
  render();
};
void popup0;

// ---- keyboard ------------------------------------------------------------------------------------------------------------------------
document.addEventListener("keydown", (ev) => {
  const mod = ev.metaKey || ev.ctrlKey, s = sess();
  if (mod && ev.key.toLowerCase() === "k") { ev.preventDefault(); S.popup = S.popup === "palette" ? null : "palette"; S.pal = { q: "", sel: 0 }; return render(); }
  if (mod && ev.key.toLowerCase() === "f" && s) { ev.preventDefault(); S.ui.find = !S.ui.find; render(); if (S.ui.find) document.getElementById("findq")?.focus(); return; }
  if (mod && ev.key.toLowerCase() === "s" && S.files.ed && document.activeElement?.id === "editor") { ev.preventDefault(); return doSave(); }
  if (ev.ctrlKey && ev.key === "`" && s && runsHere(s)) { ev.preventDefault(); return acts["toggle-term"](); }
  const id = ev.target.id;
  if (id === "palq") {
    const items = paletteItems(s);
    if (ev.key === "ArrowDown") { ev.preventDefault(); S.pal.sel = (S.pal.sel + 1) % Math.max(1, items.length); render(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); S.pal.sel = (S.pal.sel + items.length - 1) % Math.max(1, items.length); render(); }
    else if (ev.key === "Enter") { ev.preventDefault(); acts["pal-run"]({ i: Math.min(S.pal.sel, items.length - 1) }); }
  } else if (id === "findq" && ev.key === "Enter") { ev.preventDefault(); stepHit(ev.shiftKey ? -1 : 1); }
  else if (id === "findq" && ev.key === "Escape") { S.ui.find = false; render(); }
  else if (id === "br-url" && ev.key === "Enter") { ev.preventDefault(); mb.browserNav("go", ev.target.value); S.browser.input = ""; }
  else if (id === "gitmsg" && ev.key === "Enter") { ev.preventDefault(); acts["git-commit"](); }
  else if (id === "editor" && ev.key === "Tab") { ev.preventDefault(); const t = ev.target, p = t.selectionStart; t.setRangeText("  ", p, t.selectionEnd, "end"); S.files.ed.text = t.value; }
  if (ev.key === "Escape" && S.popup && id !== "findq") { S.popup = null; S.pal = { q: "", sel: 0 }; render(); }
});
addEventListener("resize", () => { S.terms[S.termCur] && attachTerm(); syncBrowser(); schedule(); });
