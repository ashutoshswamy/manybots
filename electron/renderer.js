// manybots window. Plain DOM, no framework: state in S, render() rebuilds #app, input values and scroll are carried over.
const { esc } = md;
const AGENTS = ["claude", "codex", "antigravity"];

// ---- themes: port of desktop/src/theme.rs --------------------------------------------------------------------------------------------
const hex = (n) => "#" + n.toString(16).padStart(6, "0");
const T = (bg, surface, raised, border, fg, muted, faint, accent, on, ok, warn, danger, add, del) => ({ bg, surface, raised, border, fg, muted, faint, accent, "on-accent": on, ok, warn, danger, "add-bg": add, "del-bg": del });
const FAMILIES = [
  { name: "manybots",
    dark: T(0x131316, 0x1a1a1f, 0x24242b, 0x31313a, 0xf4f1f3, 0xa9a5af, 0x6c6873, 0xff5c8a, 0x2a0614, 0x6fd3a0, 0xf0c36a, 0xff6b5e, 0x143325, 0x3a1d20),
    light: T(0xfbf9fa, 0xf2eef0, 0xe9e3e6, 0xdad2d6, 0x1a1417, 0x5e555a, 0x9a9097, 0xc81f58, 0xffffff, 0x1f7a52, 0x8d6200, 0xb0301f, 0xdcf3e6, 0xfce1de) },
  { name: "Claude",
    dark: T(0x262624, 0x1f1e1d, 0x30302e, 0x3d3d3a, 0xf0eee6, 0xb0aea5, 0x7a7870, 0xd97757, 0x1f1e1d, 0x7fc88f, 0xe0b252, 0xf2736b, 0x1f3326, 0x3d2220),
    light: T(0xfaf9f5, 0xf0eee6, 0xe8e5da, 0xdad7ca, 0x1f1e1d, 0x5e5d59, 0x9a978c, 0xb5532f, 0xffffff, 0x2e7d46, 0x8a6100, 0xb42318, 0xdcf0df, 0xfbe0dc) },
  { name: "Codex",
    dark: T(0x0f0f10, 0x171718, 0x232325, 0x2e2e31, 0xececec, 0xa1a1a6, 0x6b6b70, 0x19c37d, 0x04140d, 0x6ccf8e, 0xf2c14e, 0xff6b6b, 0x12281c, 0x331a1c),
    light: T(0xffffff, 0xf7f7f8, 0xececee, 0xdcdce0, 0x0d0d0d, 0x5d5d63, 0x9a9aa0, 0x0a7f5a, 0xffffff, 0x1a7f37, 0x9a6700, 0xc62828, 0xdcf5e3, 0xfde3e3) },
  { name: "Antigravity",
    dark: T(0x101218, 0x171a22, 0x20242f, 0x2b3040, 0xe8eaf0, 0xa0a8bc, 0x667089, 0x7ba7ff, 0x08142e, 0x81c995, 0xfdd663, 0xf28b82, 0x15291f, 0x34202a),
    light: T(0xfbfcff, 0xf1f3f9, 0xe5e8f1, 0xd5d9e6, 0x1a1d27, 0x555c70, 0x949bb0, 0x1a62e0, 0xffffff, 0x1e7e34, 0x946200, 0xc5221f, 0xdff3e4, 0xfce4e2) },
];
const osDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (S.theme.mode === "system" ? osDark.matches : S.theme.mode === "dark");
const famIndex = (name) => Math.max(0, FAMILIES.findIndex((f) => f.name.toLowerCase() === (name || "").toLowerCase()));
function applyTheme(fam = famIndex(S.theme.family), dark = isDark()) {
  const t = FAMILIES[fam][dark ? "dark" : "light"], r = document.documentElement.style;
  for (const k in t) r.setProperty("--" + k, hex(t[k]));
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
osDark.addEventListener("change", () => { applyTheme(); render(); });

// ---- state ----------------------------------------------------------------------------------------------------------------------------
const S = {
  acct: null, theme: { family: "manybots", mode: "system" }, server: "", history: [], platform: "", version: "",
  agents: {}, welcome: true, homeTab: "start", agent: "claude", mode: "host", folder: null, access: "files",
  link: "", name: "", code: "", hsearch: "", confirmClear: false, err: "", busyAuth: false,
  carry: null, loggingIn: {}, modeMenu: false, stick: false, prefs: { autoApprove: false, autoScroll: true, review: "auto", actions: "auto" }, sessions: new Map(), tabs: [], cur: null, popup: null, linkMins: 60, update: null, focused: true, history_pos: null,
};
const sess = () => S.sessions.get(S.cur);
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const base = (who) => (who || "").replace(/ \(owner\)$/, "");
const tag = (name) => (name || "").split(/\s+/).join("");
const fmtTokens = (n) => (n < 1000 ? String(n) : n < 1e6 ? (n / 1e3).toFixed(1) + "k" : (n / 1e6).toFixed(2) + "M");
const ago = (ts) => { const s = Math.max(0, Date.now() - ts) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };
const folderLabel = (p) => (p ? p.split(/[\\/]/).filter(Boolean).pop() || p : "temporary folder");
const errMsg = (e) => (e && e.message ? e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "") : String(e));
const LINK_TIMES = [[5, "5 min"], [15, "15 min"], [60, "1 hour"], [360, "6 hours"], [1440, "24 hours"], [0, "Until revoked"]];

// ---- small pieces ---------------------------------------------------------------------------------------------------------------------
const icon = (n, extra = "") => `<i class="ic ${extra}" style="--m:url(assets/icons/hero/${n}.svg)"></i>`;
const LOGO_COLOR = { claude: "#d97757", antigravity: "#3186ff", codex: "var(--fg)" };
const logo = (a, size = 16) => `<i class="ic" style="--m:url(assets/icons/${a === "claude" || a === "antigravity" ? a : "codex"}.svg);width:${size}px;height:${size}px;color:${LOGO_COLOR[a] || LOGO_COLOR.codex}"></i>`;
const wordmark = (size) => `<div class="wordmark" style="font-size:${size}px"><i class="ic" style="--m:url(assets/icons/manybots.svg);width:${size * 1.1}px;height:${size * 1.1}px"></i>manybots</div>`;
const dot = (c, cls = "") => `<span class="dot ${cls}" style="--c:${c}"></span>`;
const btn = (kind, act, text, o = {}) => `<button class="btn ${kind}${o.cls ? " " + o.cls : ""}" data-act="${act}"${o.data || ""}${o.dis ? " disabled" : ""}${o.title ? ` title="${esc(o.title)}"` : ""}${o.style ? ` style="${o.style}"` : ""}>${o.icon ? icon(o.icon) : ""}${text ? esc(text) : ""}</button>`;
const seg = (id, opts, active) => `<div class="seg">${opts.map(([k, t]) => `<button class="${active === k ? "on" : ""}" data-act="seg" data-id="${id}" data-key="${esc(k)}">${AGENTS.includes(k) ? logo(k, 14) : ""}${esc(t)}</button>`).join("")}</div>`;
const field = (label, id, value, ph = "") => `<div class="field"><div class="label">${esc(label)}</div><input class="input" id="${id}" data-bind="${id}" value="${esc(value)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false"></div>`;
const banner = () => (S.err ? `<div class="banner" data-act="clear-err">${esc(S.err)}</div>` : "");
const themeFab = () => `<div class="theme-fab nodrag">${btn("ghost icon", "popup", "", { data: ' data-name="theme"', icon: "swatch", title: "Theme" })}</div>`;
function face(who, agent, img) {
  if (who === agent && !img) return `<div class="face agent">${logo(agent, 16)}</div>`;
  if (img) return `<img class="face" src="${esc(img)}" alt="">`;
  const colors = ["var(--accent)", "var(--ok)", "var(--warn)"];
  const h = [...who].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0);
  return `<div class="face" style="background:${who === "!" ? "var(--danger)" : colors[h % 3]}">${esc(who === "!" ? "!" : (who[0] || "").toUpperCase())}</div>`;
}
/** A sign-in button for an agent whose CLI is installed but not logged in. */
const loginBtn = (a, st) => (st === "not logged in" ? `<button class="small login" data-act="agent-login" data-agent="${a}">${S.loggingIn[a] ? "Waiting…" : "Sign in"}</button>` : "");
function statusLook(st) {
  return { ready: ["var(--ok)", "ready"], "not logged in": ["var(--warn)", "not logged in"], "not installed": ["var(--danger)", "not installed"] }[st] || ["var(--faint)", "checking"];
}

// ---- welcome / sign-in ----------------------------------------------------------------------------------------------------------------
function welcomeView() {
  const preview = `<div class="preview">
    <div class="ph">${logo("claude")}<b>Claude</b><span class="faint" style="font-size:12px">host runs it</span><span class="grow"></span>
      <span class="row"><i class="pf" style="background:var(--accent)">M</i><i class="pf" style="background:var(--ok)">D</i><i class="pf" style="background:var(--warn)">A</i></span><span class="muted" style="font-size:12px;margin-left:4px">3 in session</span></div>
    <div class="body">
      <div class="row" style="gap:12px;align-items:flex-start"><span class="who muted">Maya</span><span>Add rate limiting to the login route</span></div>
      <div class="row" style="gap:12px;align-items:flex-start"><span class="who accent">Claude</span><span>Reading the route first, then adding a limiter.</span></div>
      <div class="col" style="padding-left:68px;gap:8px">
        <div class="row" style="gap:8px"><span style="color:var(--ok)">✓</span><span class="muted" style="padding:0 8px;border-radius:4px;background:var(--raised)">Edit</span><span>src/auth/login.ts</span></div>
        <div style="border:1px solid var(--border);border-radius:var(--r);overflow:hidden"><div class="diff del"><span>-</span><span>const user = await find(email)</span></div><div class="diff add"><span>+</span><span>if (limiter.hit(ip)) return tooMany()</span></div></div>
      </div>
      <div class="row" style="gap:12px;padding-left:8px;border-left:2px solid var(--accent)"><span class="muted" style="width:48px">Dev</span><span>@Maya is five a minute the right limit?</span></div>
    </div>
    <div class="pcomp"><div class="in">Prompt claude</div><div class="go">${icon("paper-airplane")}</div></div></div>`;
  const perks = [["link", "Invite link"], ["chat-bubble-left-right", "One shared chat"], ["shield-check", "You set the limits"]];
  return `<div class="welcome drag">${themeFab()}<div class="welcome-in"><div class="welcome-body">
    <div class="welcome-copy">${wordmark(20)}
      <div class="col" style="gap:16px"><h1>One agent.<br>Up to six people.</h1><p class="lede">Share a live coding-agent session. Everyone watches, prompts and tags each other in one chat.</p></div>
      <div class="row nodrag" style="gap:16px;flex-wrap:wrap">${btn("primary big", "start", "Get started")}<div class="perks">${perks.map(([i, t]) => `<span>${icon(i)}${t}</span>`).join("")}</div></div>
      <div class="works"><span class="faint" style="font-size:12px">Works with</span>${AGENTS.map((a) => `<span>${logo(a, 15)}${capital(a)}</span>`).join("")}</div>
    </div><div style="width:440px;flex:none" class="nodrag">${preview}</div></div></div></div>`;
}

function signInView() {
  return `<div class="signin drag">${themeFab()}<div class="signin-in nodrag">${wordmark(26)}
    <div class="col" style="gap:4px"><h2>Sign in to continue</h2><div class="muted">Sessions, usage and stats belong to your account. Signing in opens your browser.</div></div>
    ${field("Relay server", "server", S.server)}
    <div class="row">${btn("primary", "signin", S.busyAuth ? "Waiting for the browser…" : "Sign in with browser", { dis: S.busyAuth })}</div>
    ${S.signinUrl ? `<div class="urlbox"><div class="label">Sign-in link</div><div class="urltext" id="signin-url">${esc(S.signinUrl)}</div><div class="row" style="gap:8px">${btn("quiet", "copy-signin", S.urlCopied ? "Copied" : "Copy link", { style: "height:28px" })}${btn("quiet", "open-signin", "Open again", { style: "height:28px" })}</div></div>` : ""}
    <div class="paste"><div class="muted" style="font-size:12px">If the app does not open by itself, paste the code shown in the browser.</div>
      <div class="row" style="gap:8px"><input class="input grow" id="code" data-bind="code" value="${esc(S.code)}" autocomplete="off" spellcheck="false">${btn("quiet", "redeem", "Continue", { style: "height:36px" })}</div></div>
    ${banner()}</div></div>`;
}

// ---- home -----------------------------------------------------------------------------------------------------------------------------
function accountBlock() {
  const a = S.acct;
  const img = a.image ? `<img class="avatar" src="${esc(a.image)}" alt="">` : `<div class="avatar">${esc((a.name || "?")[0].toUpperCase())}</div>`;
  return `<div class="col" style="gap:12px"><div class="row" style="gap:12px">${img}<div class="col grow"><div class="trunc" style="font-weight:500">${esc(a.name)}</div>${a.email ? `<div class="trunc muted" style="font-size:12px">${esc(a.email)}</div>` : ""}</div></div>
    <div class="row" style="gap:8px;flex-wrap:wrap">${btn("primary", "dashboard", "Dashboard")}${btn("quiet", "signout", "Sign out")}</div></div>`;
}
function clearBlock() {
  const mac = S.platform === "darwin" && mb.uninstall;
  if (S.confirmUninstall) return `<div class="danger-box"><b style="color:var(--danger)">Uninstall manybots?</b><div class="muted" style="font-size:12px">This removes the app and everything it stored on this computer: sign-in, session list, usage totals, settings and scratch folders. Your project folders and your account on the website are not touched.</div>
    <div class="row" style="gap:8px">${btn("danger", "uninstall-yes", "Uninstall")}${btn("quiet", "uninstall-no", "Cancel")}</div></div>`;
  if (!S.confirmClear) return `<div class="row" style="gap:8px">${btn("quiet", "clear", "Clear local data")}${mac ? btn("quiet", "uninstall", "Uninstall") : ""}</div>`;
  return `<div class="danger-box"><b style="color:var(--danger)">Clear local data?</b><div class="muted" style="font-size:12px">This removes your session list, usage totals and saved settings from this computer. You stay signed in. Your project folders and your account on the website are not touched.</div>
    <div class="row" style="gap:8px">${btn("danger", "clear-yes", "Delete")}${btn("quiet", "clear-no", "Cancel")}</div></div>`;
}
function step(n, title, hint, body) {
  return `<div class="step"><div class="n">${n}</div><div class="col grow" style="gap:12px"><div class="col" style="gap:2px"><h3>${title}</h3><div class="hint">${hint}</div></div>${body}</div></div>`;
}
function setting(name, desc, control) { return `<div class="setting"><div class="col grow" style="gap:2px"><div class="nm">${name}</div><div class="ds">${desc}</div></div><div style="flex:none">${control}</div></div>`; }
const LEVELS = [["files", "Files only"], ["web", "Files + web"], ["everything", "Everything"]];
const levelNote = (a) => (a === "everything" ? "Can run any command and touch anything this account can." : a === "web" ? "Reads and edits files in the folder and can search and fetch from the web." : "Reads and edits files in the folder. No shell, no network.");

function startPanel() {
  const picks = AGENTS.map((a) => {
    const on = S.agent === a, [c, t] = statusLook(S.agents[a]);
    return `<div class="pick agent ${on ? "on" : ""}" data-act="pick-agent" data-agent="${a}"><div class="row" style="justify-content:space-between">${logo(a, 22)}${on ? icon("check", "accent") : ""}</div>
      <div class="col" style="gap:2px"><b>${capital(a)}</b><div class="row muted" style="gap:8px;font-size:12px">${dot(c)}${t}</div>${loginBtn(a, S.agents[a])}</div></div>`;
  }).join("");
  const modes = [["host", "Host runs", "Every prompt runs on your machine and your plan. Guests need nothing installed."],
    ["local", "Everyone runs their own", "Each person's prompts run on their own machine and plan. Everyone needs the agent installed, and files stay local."]]
    .map(([k, t, n]) => `<div class="pick ${S.mode === k ? "on" : ""}" data-act="pick-mode" data-mode="${k}"><span class="radio">${S.mode === k ? dot("var(--accent)") : ""}</span><div class="col grow" style="gap:4px"><b>${t}</b><div class="muted" style="font-size:12px">${n}</div></div></div>`).join("");
  const workspace = `<div class="col">${setting("Working folder", "The agent can read and change files here. Anyone you let prompt in host mode can ask it to.",
      `<div class="row" style="gap:8px"><div class="pathbox trunc">${esc(folderLabel(S.folder))}</div>${btn("quiet", "pick-folder", "Choose folder")}</div>`)}
    <div class="col" style="gap:8px;padding:12px 0;border-top:1px solid var(--border)"><div class="nm" style="font-size:13px;font-weight:500">Agent access</div>${seg("access", LEVELS, S.access)}<div class="muted" style="font-size:12px">${levelNote(S.access)}</div></div></div>`;
  const summary = `${capital(S.agent)} · ${S.mode === "host" ? "host runs" : "everyone runs their own"} · ${folderLabel(S.folder)}`;
  return `<div class="col" style="gap:32px">
    ${step(1, "Pick an agent", "It runs on the machine of whoever runs the prompt.", `<div class="picks">${picks}</div>`)}
    ${step(2, "Decide who runs it", "You can invite people either way.", `<div class="picks">${modes}</div>`)}
    ${step(3, "Set up the workspace", "Where it works and what it may touch.", workspace)}
    ${S.carry ? `<div class="summary" style="flex-direction:column;align-items:stretch;border-color:var(--accent)"><b>Carry your teammates over from "${esc(S.carry.title)}"?</b><div class="muted" style="font-size:12px">${esc(S.carry.names.join(", "))} would be added to the new session automatically, with the same roles. They need manybots open on that session to be added.</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${btn("primary", "carry-yes", "Yes, add them", { style: "height:36px" })}${btn("quiet", "carry-no", "No, start fresh", { style: "height:36px" })}${btn("ghost", "carry-cancel", "Cancel", { style: "height:36px" })}</div></div>`
      : `<div class="summary"><div class="trunc muted grow" style="font-size:13px">${esc(summary)}</div>${btn("primary big", "create", "Create session", { style: "height:40px;padding:0 24px" })}</div>`}</div>`;
}
function joinPanel() {
  return `<div class="card"><b>Invite</b><div class="col" style="gap:16px"><div class="row" style="gap:12px;flex-wrap:wrap"><div class="grow" style="min-width:220px">${field("Invite link", "link", S.link, "manybots://join/…")}</div><div style="width:180px;flex:none">${field("Your name", "name", S.name || S.acct.name)}</div></div>
    <div class="row">${btn("primary", "join", "Join session")}</div></div></div>`;
}
function tabTitle(sid) {
  const e = S.history.find((h) => h.joined.id === sid);
  return e && e.title ? e.title : `${capital(S.sessions.get(sid)?.j.agent || e?.joined.agent)} session`;
}
function homeView() {
  const nav = [["start", "plus", "Start a session"], ["join", "arrow-right-end-on-rectangle", "Join a session"]]
    .map(([k, ic, t]) => `<button class="${S.homeTab === k ? "on" : ""}" data-act="home-tab" data-tab="${k}">${icon(ic)}${t}</button>`).join("");
  const q = S.hsearch.toLowerCase();
  const hist = S.history.filter((e) => !q || (e.title || "").toLowerCase().includes(q) || (S.index[e.joined.id] || "").toLowerCase().includes(q)).slice(0, 20);
  const recent = `<div class="sect"><div class="label">Recent sessions</div>
    ${S.history.length ? `<input class="input" id="hsearch" data-bind="hsearch" value="${esc(S.hsearch)}" placeholder="Search sessions" autocomplete="off">` : ""}
    ${!S.history.length ? `<div class="faint" style="font-size:12px">Sessions you start or join show up here.</div>` : !hist.length ? `<div class="faint" style="font-size:12px">No session mentions that.</div>` : ""}
    ${hist.map((e) => `<div class="hist" data-act="reopen" data-sid="${e.joined.id}">${logo(e.joined.agent, 14)}<div class="col grow"><div class="trunc t">${esc(e.title || capital(e.joined.agent) + " session")}</div><div class="trunc s">${esc(e.joined.role)} · ${ago(e.ts)}${q && !(e.title || "").toLowerCase().includes(q) ? " · found in the conversation" : ""}</div></div></div>`).join("")}</div>`;
  const machine = `<div class="sect" style="gap:8px"><div class="label">On this machine</div>${AGENTS.map((a) => { const [c, t] = statusLook(S.agents[a]); return `<div class="status" style="flex-wrap:wrap">${logo(a, 14)}<span>${capital(a)}</span>${dot(c)}<span class="muted" style="font-size:12px">${t}</span>${loginBtn(a, S.agents[a])}</div>`; }).join("")}</div>`;
  const open = S.tabs.length ? `<div class="sect"><div class="label">Open tabs</div>${S.tabs.map((id) => { const s = S.sessions.get(id); return `<div class="hist" data-act="switch" data-sid="${id}">${logo(s?.j.agent, 14)}<div class="grow trunc t">${esc(tabTitle(id))}</div>${s?.busy ? dot("var(--accent)", "pulse") : ""}<span class="x" data-act="close-tab" data-sid="${id}">${icon("x-mark")}</span></div>`; }).join("")}</div>` : "";
  const [title, sub] = S.homeTab === "join" ? ["Join a session", "Paste the invite link someone sent you."] : ["Start a session", "Pick an agent, decide who runs it, then share the invite link."];
  return `<div class="home">${themeFab()}
    <div class="rail"><div class="top drag">${wordmark(20)}<div class="nav nodrag">${nav}</div></div>
      <div class="scroll" data-scroll="rail">${open}${machine}${recent}${clearBlock()}</div><div class="acct">${accountBlock()}</div></div>
    <div class="main" data-scroll="main"><div class="main-in"><div class="col" style="gap:4px"><h1>${title}</h1><div class="muted">${sub}</div></div>${S.homeTab === "join" ? joinPanel() : startPanel()}${banner()}</div></div></div>`;
}

// ---- session --------------------------------------------------------------------------------------------------------------------------
const loadLinks = (sid) => { try { return JSON.parse(localStorage.getItem(`mb-links-${sid}`)) || {}; } catch { return {}; } };
const saveLinks = (s) => localStorage.setItem(`mb-links-${s.j.id}`, JSON.stringify(s.links));
const newSess = (j, name) => ({ j, me: name || S.acct?.name || "", lines: [], busy: false, archived: false, room: { watchers: 0, busy: false, runner: j.role === "owner" ? j.mid : "", members: [] },
  members: [], images: {}, proposals: [], open: new Set(), queue: [], verdict: {}, invRole: "editor", copied: false, shared: false, confirmShare: false,
  stats: { runs: 0, input: 0, cached: 0, output: 0, ms: 0, cost: 0, hasCost: false, limits: [], ctx: null, ctxMax: null }, folder: null, access: "files", draft: "", sel: 0, willing: false, attach: [], canReview: new Set(), undoable: false, catalog: null, pending: [], links: loadLinks(j.id), warned: false, runStart: 0, byPerson: {}, lastWho: "", perm: S.prefs.actions === "manual" ? "manual" : "edit", sending: false, share: false, live: null, liveV: 0, roomSig: "", typedAt: 0 });

function addUsage(st, u) {
  st.runs++; st.input += u.input || 0; st.cached += u.cached || 0; st.output += u.output || 0; st.ms += u.ms || 0;
  if (u.cost != null) { st.cost += u.cost; st.hasCost = true; }
  if (u.ctx != null) { st.ctx = u.ctx; st.ctxMax = u.ctx_max ?? st.ctxMax; }
  if (u.limits?.length) st.limits = u.limits;
}
const usageLabel = (st) => (st.limits[0] ? `Usage ${Math.round(st.limits[0].pct)}%` : st.runs ? `Usage ${fmtTokens(st.input + st.output)}` : "Usage");
const people = (s) => [...new Set([...s.members.filter((m) => m !== s.me).map(tag), s.j.agent])];
const runsHere = (s) => !s.archived && (s.j.mode === "local" || s.room.runner === s.j.mid);

/** Port of on_event_in: the transcript is rebuilt from the event stream. */
function onEvent(sid, e) {
  const s = S.sessions.get(sid); if (!s) return;
  const a = s.j.agent;
  switch (e.type) {
    case "gone": S.history = S.history.filter((h) => h.joined.id !== sid); closeLocal(sid); S.err = "That session has ended."; return;
    case "archive": s.archived = true; s.busy = false; s.proposals = []; break;
    case "proposal": s.proposals.push(e); break;
    case "resolved": s.proposals = s.proposals.filter((p) => p.id !== e.id); break;
    case "agent": { const l = s.lines[s.lines.length - 1]; if (l && l.k === "msg" && !l.mid && l.who === a) l.text += e.text || ""; else s.lines.push({ k: "msg", who: a, text: e.text || "", mid: null }); break; }
    case "usage": if (e.usage) addUsage(s.stats, e.usage); break;
    case "user": {
      s.busy = !s.archived;
      const mine = e.mid && e.mid === s.j.mid && s.lines.findLast((l) => l.pending && l.k === "msg" && l.text.trim() === (e.text || "").trim());
      if (mine) { mine.pending = false; mine.who = e.who || mine.who; } else s.lines.push({ k: "msg", who: e.who || "", text: e.text || "", mid: e.mid || null });
      const h = S.history.find((x) => x.joined.id === sid); if (h && !h.title) h.title = (e.text || "").slice(0, 60);
      break;
    }
    case "chat": {
      const mine = e.mid && e.mid === s.j.mid && s.lines.findLast((l) => l.pending && l.k === "chat" && l.text.trim() === (e.text || "").trim());
      if (mine) { mine.pending = false; mine.who = e.who || mine.who; } else s.lines.push({ k: "chat", who: e.who || "", text: e.text || "", mid: e.mid || null });
      break;
    }
    case "join": {
      const who = e.who || ""; s.lines.push({ k: "note", text: `${who} joined` });
      const plain = base(who); if (!s.members.includes(plain)) s.members.push(plain);
      if (!s.room.runner) s.room.runner = e.runner || "";
      if (e.mid && e.image && /^https:\/\/img\.clerk\.com\//.test(e.image)) s.images[e.mid] = e.image;
      break;
    }
    case "tool": {
      const t = { id: e.id || "", name: e.name || "", summary: e.text || "", status: e.status || "", detail: e.detail || "" };
      const old = s.lines.slice(-60).reverse().find((l) => l.k === "tool" && l.t.id === t.id);
      if (old) old.t = t; else s.lines.push({ k: "tool", t });
      break;
    }
    case "files": if (e.files) { for (const c of e.files) delete s.verdict[c.path]; s.lines.push({ k: "files", id: e.id || "", files: e.files }); } break;
    case "done": {
      s.busy = false;
      if (s.queue.length && !s.archived) mb.prompt(sid, s.queue.shift()).catch((x) => (S.err = errMsg(x)));
      break;
    }
    case "error": s.busy = false; s.lines.push({ k: "msg", who: "!", text: e.text || "", mid: null }); break;
  }
  onEventExtra(sid, s, e);
}

function toolRow(s, t, readonly) {
  const open = s.open.has(t.id), has = !!t.detail;
  const state = t.status === "running" ? dot("var(--accent)", "pulse") : t.status === "error" ? `<span style="color:var(--danger)">✕</span>` : `<span style="color:var(--ok)">✓</span>`;
  const diffLines = (d) => d.split("\n").map((l) => `<div class="${l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : "muted"}">${esc(l)}</div>`).join("");
  return `<div class="tool col" style="flex:none"><div class="head ${has ? "click" : ""}" ${has && !readonly ? `data-act="tool" data-id="${esc(t.id)}"` : ""}><span class="state">${state}</span><span class="badge">${esc(t.name)}</span>
    <span class="grow trunc" style="font-size:12px">${esc(t.summary)}</span>${has ? `<span class="faint" style="font-size:11px;padding-right:8px">${open ? "hide" : "show"}</span>` : ""}</div>${open && has ? `<div class="diffbox">${diffLines(t.detail)}</div>` : ""}</div>`;
}
function filesRow(s, l, readonly) {
  const rows = l.files.slice(0, 12).map((f) => {
    const [b, c] = f.kind === "created" ? ["A", "var(--ok)"] : f.kind === "deleted" ? ["D", "var(--danger)"] : ["M", "var(--warn)"];
    const lines = (f.diff || "").split("\n"), adds = lines.filter((x) => x.startsWith("+ ")).length, dels = lines.filter((x) => x.startsWith("- ")).length;
    const verdict = s.verdict[f.path], review = !readonly && runsHere(s) && verdict == null && s.canReview.has(f.path);
    const small = (act, t, col) => `<button class="small" data-act="${act}" data-path="${esc(f.path)}" style="color:${col}">${t}</button>`;
    const diff = f.diff ? `<div class="fdiff">${f.diff.split("\n").map((x) => `<div class="${x.startsWith("+ ") ? "add" : x.startsWith("- ") ? "del" : "muted"}">${esc(x)}</div>`).join("")}</div>` : "";
    return `<div class="fwrap"><div class="f"><b style="width:12px;color:${c}">${b}</b><span class="grow trunc">${esc(f.path)}</span>${adds ? `<span style="color:var(--ok)">+${adds}</span>` : ""}${dels ? `<span style="color:var(--danger)">-${dels}</span>` : ""}
      ${verdict != null ? `<span style="font-size:11px;color:${verdict ? "var(--ok)" : "var(--muted)"}">${verdict ? "kept" : "rejected"}</span>` : ""}${review ? `<span class="row" style="gap:4px">${small("keep-file", "Keep", "var(--ok)")}${small("reject-file", "Reject", "var(--danger)")}</span>` : ""}</div>${diff}</div>`;
  }).join("");
  return `<div class="filescard"><div class="hd">${l.files.length} file${l.files.length === 1 ? "" : "s"} changed</div>${rows}${l.files.length > 12 ? `<div class="more">and ${l.files.length - 12} more</div>` : ""}</div>`;
}

function logHtml(s, opts = {}) {
  const owner = s.j.role === "owner", viewer = s.j.role === "viewer", a = s.j.agent, readonly = !!opts.readonly;
  const known = [...people(s), tag(s.me)], me = tag(s.me);
  const imgOf = (mid) => (mid && s.images[mid]) || (mid === s.j.mid ? S.acct?.image : null);
  const hits = !readonly && S.ui.find ? findHits(s) : [];
  const empty = s.lines.every((l) => l.k === "note");
  const rows = s.lines.map((l, i) => {
    let h;
    if (l.k === "note") h = `<div class="note">${esc(l.text)}</div>`;
    else if (l.k === "tool") h = toolRow(s, l.t, readonly);
    else if (l.k === "files") h = filesRow(s, l, readonly);
    else if (l.k === "approval") h = approvalRow(s, l, i, readonly);
    else if (l.k === "ask") h = askRow(s, l, readonly);
    else {
      const mentionsMe = md.mentions(esc(l.text), known, me).includes("mention me");
      if (l.k === "chat") h = `<div class="msg chat ${mentionsMe ? "mine" : ""}${l.pending ? " pending" : ""}">${face(l.who, "", imgOf(l.mid))}<div class="col grow" style="gap:2px"><div class="nm">${esc(l.who)}</div><div class="txt">${md.mentions(md.linkify(esc(l.text)), known, me)}</div></div></div>`;
      else {
        const isAgent = !l.mid && l.who === a, failed = l.who === "!";
        h = `<div class="msg ${!isAgent && mentionsMe ? "mine" : ""}${l.pending ? " pending" : ""}">${face(l.who, isAgent ? a : "", imgOf(l.mid))}<div class="col grow" style="gap:2px"><div class="nm ${failed ? "err" : isAgent ? "agent" : ""}">${failed ? "error" : esc(capital(l.who))}</div>
          ${isAgent || failed ? `<div class="prose">${md.render(l.text, known, me)}</div>` : `<div class="txt">${md.mentions(md.linkify(esc(l.text)), known, me)}</div>`}</div></div>`;
      }
    }
    return hits.includes(i) ? `<div class="hit${hits[S.ui.findAt % hits.length] === i ? " cur" : ""}" data-hit="${i}">${h}</div>` : h;
  }).join("");
  const props = readonly ? "" : s.proposals.filter((p) => owner || p.mid === s.j.mid).map((p) => `<div class="proposal"><div>${esc(p.who || "")} · awaiting owner approval</div><div>${esc(p.text || "")}</div>
    ${owner ? `<div class="row" style="gap:8px">${btn("quiet", "control", "Approve prompt", { data: ` data-action="approve" data-mid="${p.mid}" data-id="${p.id}"` })}${btn("quiet", "control", "Reject", { data: ` data-action="reject" data-mid="${p.mid}" data-id="${p.id}"` })}</div>` : ""}</div>`).join("");
  return `<div class="log" ${readonly ? "" : `id="log" data-scroll="log"`} ${readonly ? `data-scroll="log-${esc(s.j.id)}"` : ""}>${empty ? `<div class="empty"><b>${viewer ? "Waiting for the first prompt" : "Nothing here yet"}</b><div class="muted">${viewer ? "You will see everything as it happens." : "Send a prompt and everyone in the session watches it run."}</div></div>` : ""}${rows}${props}${s.busy ? `<div class="working">${dot("var(--accent)", "pulse")}${capital(a)} is working</div>` : ""}</div>`;
}

function barHtml(s, narrow) {
  const owner = s.j.role === "owner", a = s.j.agent, here = runsHere(s);
  const who = s.archived ? "Replay" : s.j.mode === "local" ? "Everyone runs locally" : here ? "You run the agent"
    : (() => { const m = s.room.members.find((x) => x.mid === s.room.runner); return m ? `${base(m.name)} runs the agent` : "Runner offline"; })();
  const tb = (act, text, on, icn) => `<button class="btn ghost${on ? " on" : ""}" data-act="${act}" title="${esc(text)}">${icn ? icon(icn) : ""}${narrow ? "" : esc(text)}</button>`;
  return `<div class="bar drag">${btn("ghost icon", "home", "", { icon: "arrow-left", title: "Back to sessions" })}
    <div class="row" style="gap:8px;padding:0 4px;flex:none">${logo(a)}<b>${capital(a)}</b></div>${narrow ? "" : `<div class="who trunc">${esc(who)}</div>`}
    ${here ? `<span class="rule"></span>${btn("ghost", "pick-folder", folderLabel(s.folder), { style: "max-width:150px", icon: "folder-open" })}
      ${narrow ? "" : btn("ghost", "popup", modelLabel(a), { data: ' data-name="model"', style: "max-width:140px" })}
      ${btn("ghost icon", "popup", "", { data: ' data-name="controls"', icon: "adjustments-horizontal", title: "Controls" })}
      <span class="rule"></span>${tb("toggle-files", "Files", S.ui.files, "folder-open")}${tb("toggle-term", "Terminal", S.ui.term, "command-line")}${btn("ghost", "run-project", "Run", { icon: "play", title: "Run this project in the built-in terminal and browser" })}${tb("toggle-browser", "Browser", S.ui.browser, "globe-alt")}${tb("popup-git", "Git", false, "code-bracket-square")}
      ${s.undoable ? btn("ghost", "undo-last", "Undo last run", { icon: "arrow-path" }) : ""}` : ""}
    <span class="grow"></span>${narrow ? "" : `<div class="row muted" style="gap:8px;padding:0 8px;font-size:12px;flex:none">${dot("#3fb950")}${s.room.members.length} online</div>`}
    ${btn("ghost", "popup", usageLabel(s.stats), { data: ' data-name="usage"' })}
    ${btn("ghost icon", "popup", "", { data: ' data-name="theme"', icon: "swatch", title: "Theme" })}
    ${owner && !s.archived ? linkClock(s) : ""}
    ${owner && !s.archived ? btn("primary", "popup", "Share", { data: ' data-name="share"', style: "height:30px;margin-left:4px" }) : `<span class="role">${esc(s.j.role)}</span>`}</div>`;
}

function peopleHtml(s) {
  if (s.archived) return "";
  const owner = s.j.role === "owner", viewer = s.j.role === "viewer", a = s.j.agent;
  const imgOf = (mid) => (mid && s.images[mid]) || (mid === s.j.mid ? S.acct?.image : null);
  let ppl = s.room.members.map((p) => {
    const state = p.typing ? "typing" : p.mid === s.room.runner && s.busy && s.j.mode === "host" ? "running" : "watching";
    const give = owner && s.j.mode === "host" && !s.busy && p.willing && s.room.runner !== p.mid ? btn("quiet", "control", "Hand off", { data: ` data-action="handoff" data-mid="${p.mid}"`, style: "height:24px;font-size:12px" }) : "";
    return `<div class="p">${face(base(p.name), "", imgOf(p.mid))}<span>${esc(base(p.name))} · ${state}</span>${give}</div>`;
  }).join("");
  if (s.room.watchers > 0) ppl += `<span class="muted">${s.room.watchers} watching on the web</span>`;
  if (owner && s.j.mode === "host") ppl += `<label class="toggle" title="Run teammates' prompts without asking you"><input type="checkbox" data-act="pref-auto-approve" ${S.prefs.autoApprove ? "checked" : ""}><span>Auto-approve teammates</span></label>`;
  if (owner && runsHere(s)) ppl += `<label class="toggle" title="Teammates see your terminal and browser, read-only"><input type="checkbox" data-act="share-live" ${s.share ? "checked" : ""}><span>Share terminal &amp; browser</span></label>`;
  if (!runsHere(s) && (s.room.live > 0 || S.ui.live)) ppl += btn("quiet", "toggle-live", S.ui.live ? "Hide shared view" : "Shared terminal & browser", { icon: "command-line", style: "height:24px;font-size:12px" });
  if (owner && s.j.mode === "host" && !s.busy && s.room.runner !== s.j.mid) ppl += btn("quiet", "control", "Take back agent", { data: ` data-action="handoff" data-mid="${s.j.mid}"`, style: "height:24px;font-size:12px" });
  if (!owner && !viewer && s.j.mode === "host") {
    const ready = S.agents[a] === "ready";
    ppl += btn("quiet", "volunteer", s.willing ? "Stop offering to run" : ready ? "Offer to run on this computer" : "Agent unavailable on this computer", { style: "height:24px;font-size:12px" });
  }
  return `<div class="people">${ppl}</div>`;
}

const MODES = [["manual", "Manual", "hand-raised"], ["edit", "Edit automatically", "code-bracket"], ["plan", "Plan", "document-text"], ["auto", "Auto", "bolt"]];
const modeNote = (a, k) => {
  const n = capital(a);
  return { manual: a === "claude" ? `${n} will ask for approval before making each edit` : `${n} can read your files but not change anything`,
    edit: `${n} will edit your files without asking`, plan: `${n} will explore the code and present a plan before editing`,
    auto: a === "claude" ? `${n} will approve actions that pass a safety check and pause for anything risky` : `${n} will act on its own within the access level you set` }[k];
};
const modeButton = (s) => { const m = MODES.find((x) => x[0] === s.perm) || MODES[1]; return `<button class="btn quiet mode-btn" data-act="mode-menu" title="Mode (Shift+Tab)">${icon(m[2])}${esc(m[1])}</button>`; };
const modeMenu = (s) => `<div class="modemenu" data-stop><div class="mh"><span>Modes</span><span class="faint"><kbd>⇧</kbd> + <kbd>tab</kbd> to switch</span></div>${MODES.map(([k, t, ic]) => `<div class="mi ${s.perm === k ? "on" : ""}" data-act="mode-pick" data-key="${k}">${icon(ic)}<div class="col grow"><b>${t}</b><span>${esc(modeNote(s.j.agent, k))}</span></div>${s.perm === k ? icon("check", "accent") : ""}</div>`).join("")}</div>`;
function setPerm(s, k) { s.perm = k; s.modeOpen = false; mb.setPerm(s.j.id, k).catch(fail); render(); }
function composerHtml(s, narrow) {
  if (s.archived) return "";
  const owner = s.j.role === "owner", viewer = s.j.role === "viewer", here = runsHere(s), a = s.j.agent;
  const sugg = suggestions(s);
  const isCmd = /^[/$]/.test(s.draft);
  const picker = sugg.length ? `<div class="sugg">${sugg.map(([n, d], i) => `<div class="theme-item ${i === s.sel ? "on" : ""}" data-act="sugg" data-i="${i}" style="margin:0"><span style="font:12px var(--mono);color:${isCmd ? "var(--fg)" : "var(--accent)"}">${esc(n)}</span><span class="muted trunc" style="font-size:12px">${esc(d)}</span></div>`).join("")}<div class="faint" style="font-size:11px;padding:4px 8px 0">Up and down to move, Tab or Enter to pick</div></div>` : "";
  const hint = viewer ? "Watch-only link. Start a message with @name to talk to someone." : "Start with @name to message a teammate instead of the agent. Type / for skills and commands.";
  const st = s.stats;
  const meter = st.ctx == null ? "" : st.ctxMax ? (() => { const f = Math.min(1, st.ctx / st.ctxMax), c = f >= 0.9 ? "var(--danger)" : f >= 0.75 ? "var(--warn)" : "var(--accent)"; return `<div class="meter">Context ${fmtTokens(st.ctx)} of ${fmtTokens(st.ctxMax)}<div class="bar5"><i style="width:${Math.max(3, f * 100)}%;--c:${c}"></i></div></div>`; })() : `<div class="meter">Context ${fmtTokens(st.ctx)} tokens</div>`;
  const queue = s.queue.length ? `<div class="queue">${s.queue.map((q, i) => `<div class="row muted" style="gap:8px">Queued: <span class="trunc grow">${esc(q)}</span><span class="x" data-act="unqueue" data-i="${i}">${icon("x-mark")}</span></div>`).join("")}</div>` : "";
  const canAttach = here && !viewer && (s.j.mode === "local" || owner);
  const chips = s.attach.length ? `<div class="row" style="gap:8px;flex-wrap:wrap">${s.attach.map((p, i) => `<div class="chip">${icon("paper-clip")}<span class="trunc" style="max-width:220px">${esc(p.split(/[\\/]/).pop())}</span><span class="x" data-act="unattach" data-i="${i}">${icon("x-mark")}</span></div>`).join("")}</div>` : "";
  const review = S.prefs.review === "manual" && s.canReview.size && !s.busy && here ? `<div class="reviewbar"><span class="grow"><b>${s.canReview.size} file change${s.canReview.size === 1 ? "" : "s"} to review</b> <span class="muted">before the next prompt</span></span>${btn("quiet", "keep-all", "Keep all", { style: "height:28px" })}${btn("quiet", "undo-last", "Undo all", { style: "height:28px" })}</div>` : "";
  return `${picker}<div class="composer">${s.modeOpen && here && !viewer ? modeMenu(s) : ""}${review}${queue}${chips}<div class="line"><div class="framed"><textarea id="prompt" rows="1" data-bind="draft" placeholder="${viewer ? "Message a teammate with @name" : `Prompt ${a}`}" spellcheck="false">${esc(s.draft)}</textarea></div>
    ${canAttach ? btn("quiet", "attach", narrow ? "" : "Attach", { icon: narrow ? "paper-clip" : null }) : ""}${btn("quiet", "popup", narrow ? "Tools" : "Commands & tools", { data: ' data-name="tools"' })}${btn("quiet", "popup", "Prompts", { data: ' data-name="prompts"' })}
    ${here && !viewer ? modeButton(s) : ""}${s.busy && here ? `<button class="btn danger" data-act="stop" style="height:34px">${icon("stop")}Stop</button>` : btn("primary", "send", !owner && !viewer ? "Propose / send" : s.busy ? "Queue" : "Send", { dis: s.sending, cls: s.sending ? "loading" : "" })}</div>
    <div class="foot"><span class="faint grow" style="min-width:0">${hint}</span>${meter}</div></div>`;
}

function sessionView(s) {
  const narrow = innerWidth < 760, here = runsHere(s);
  const tabs = S.tabs.length > 1 ? `<div class="tabs">${S.tabs.map((id) => `<div class="tab ${id === S.cur ? "on" : ""}" data-act="switch" data-sid="${id}">${logo(S.sessions.get(id)?.j.agent, 14)}<span class="trunc">${esc(tabTitle(id))}</span>${S.sessions.get(id)?.busy ? dot("var(--accent)", "pulse") : ""}<span class="x" data-act="close-tab" data-sid="${id}">${icon("x-mark")}</span></div>`).join("")}</div>` : "";
  const other = innerWidth > 1000 && S.ui.split && S.ui.split !== S.cur ? S.sessions.get(S.ui.split) : null;
  const split = other ? `<div class="splitpane"><div class="row sp-head">${logo(other.j.agent, 14)}<b class="grow trunc">${esc(tabTitle(other.j.id))}</b>${btn("ghost icon", "split-off", "", { icon: "x-mark", title: "Close split" })}</div>${logHtml(other, { readonly: true })}</div>` : "";
  return `<div class="session">${barHtml(s, narrow)}${tabs}<div class="work">${here && S.ui.files ? filesPanel(s) : ""}
    <div class="chatcol">${S.ui.find ? findBar(s) : ""}${peopleHtml(s)}${logHtml(s)}${here && S.ui.term ? termPanel() : ""}${!here && S.ui.live ? livePanel(s) : ""}${S.err ? `<div style="padding:0 20px 8px">${banner()}</div>` : ""}${composerHtml(s, narrow)}</div>${split}${S.ui.browser ? browserPane() : ""}</div></div>`;
}

// ---- popups ---------------------------------------------------------------------------------------------------------------------------
function popup() {
  const p = S.popup; if (!p) return "";
  const wrap = (w, body) => `<div class="pop-back" data-act="popup-close"><div class="pop" style="--w:${w}px" data-stop data-scroll="pop-${p}">${body}</div></div>`;
  if (p === "theme") {
    const dark = isDark(), cur = famIndex(S.theme.family);
    return wrap(300, `<div class="head"><div class="sub">Appearance</div>${seg("look", [["system", "Auto"], ["dark", "Dark"], ["light", "Light"]], S.theme.mode)}<div class="sub" style="padding-top:4px">Color theme</div></div>
      <div style="padding:0 0 4px">${FAMILIES.map((f, i) => { const t = f[dark ? "dark" : "light"]; return `<div class="theme-item ${i === cur ? "on" : ""}" data-act="theme" data-i="${i}"><span class="sw"><i style="background:${hex(t.bg)}"></i><i style="background:${hex(t.surface)}"></i><i style="background:${hex(t.accent)}"></i></span><span class="grow">${f.name}</span>${i === cur ? `<span class="accent" style="font-size:11px">selected</span>` : ""}</div>`; }).join("")}</div>`);
  }
  const s = sess();
  if (p === "share" && s) return wrap(280, `<div class="pad"><div class="label">Links expire after</div><div class="row" style="flex-wrap:wrap;gap:4px">${LINK_TIMES.map(([m, t]) => `<button class="btn quiet ${S.linkMins === m ? "on" : ""}" data-act="link-mins" data-m="${m}" style="height:26px;font-size:12px;padding:0 8px;${S.linkMins === m ? "background:var(--raised);border-color:var(--accent)" : ""}">${t}</button>`).join("")}</div>
    <div class="faint" style="font-size:11px">Revoke links any time. A session still ends 24 hours after it starts.</div><div class="hr"></div>
    <div class="label">Invite a teammate</div>${seg("inv", [["editor", "Can edit"], ["viewer", "Watch only"]], s.invRole)}${btn("quiet", "invite", s.copied ? "Link copied" : "Copy invite link", { style: "justify-content:flex-start" })}${linkLine(s.links.invite, "Invite link")}<div class="hr"></div>
    <div class="label">Read-only page</div>${btn("quiet", "share-web", s.shared ? "Browser link copied" : "Copy read-only link", { style: "justify-content:flex-start" })}${linkLine(s.links.web, "Read-only link")}<div class="hr"></div>${btn("quiet", "revoke-all", "Revoke all links", { style: "justify-content:flex-start;color:var(--danger)" })}<div class="faint" style="font-size:11px">Stops every invite and read-only link from working. People already in the session stay.</div></div>`);
  return popupMore(p, s, wrap);
}

// ---- render ---------------------------------------------------------------------------------------------------------------------------
function view() {
  if (!S.acct) return S.welcome ? welcomeView() : signInView();
  const s = sess();
  return s ? sessionView(s) : homeView();
}
const SCROLL_NEAR = 80;
let shown = "";
function render() {
  const app = document.getElementById("app");
  const log = document.getElementById("log"), stick = S.stick || (log && S.prefs.autoScroll && log.scrollHeight - log.scrollTop - log.clientHeight < SCROLL_NEAR);
  const had = new Set(app.querySelectorAll("[data-scroll]")), at = `${S.acct ? 1 : 0}|${S.cur}`;
  morph(app, view() + popup() + (S.update ? `<div id="update"><div><span>manybots ${esc(S.update)} is available</span>${btn("primary", "get-update", S.updating ? `Updating ${S.updating}` : mb.updateInstall ? "Update and restart" : "Get it", { style: "height:28px", dis: !!S.updating })}${btn("ghost", "dismiss-update", "Later")}</div></div>` : "") + (S.uiUpdate ? `<div id="uiupdate" style="top:${S.update ? 100 : 58}px"><div><span>A newer interface is ready. Reloading keeps your sessions.</span>${btn("primary", "ui-reload", "Reload", { style: "height:28px" })}${btn("ghost", "dismiss-ui", "Later")}</div></div>` : ""));
  // Scroll offsets live on the elements and survive the patch. Only a freshly drawn scroller, or another tab's transcript, is placed.
  app.querySelectorAll("[data-scroll]").forEach((el) => {
    const isLog = el.dataset.scroll === "log";
    if (!had.has(el) || (isLog && shown !== at)) el.scrollTop = isLog ? el.scrollHeight : 0;
    else if (isLog && stick) el.scrollTop = el.scrollHeight;
  });
  shown = at; S.stick = false;
  autosize(document.getElementById("prompt"));
  afterRender(); applyLoading();
}
const autosize = (ta) => { if (ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 160) + "px"; } };
let queued = false;
const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); } };

// ---- actions --------------------------------------------------------------------------------------------------------------------------
const fail = (e) => { S.err = errMsg(e); render(); };
async function refreshHistory() { S.history = (await mb.boot()).history; }
async function openJoined(j, extra = {}) {
  const s = Object.assign(newSess(j, S.acct.name), extra);
  if (!S.sessions.has(j.id)) { S.sessions.set(j.id, s); if (!S.tabs.includes(j.id)) S.tabs.push(j.id); }
  S.cur = j.id; S.err = ""; await refreshHistory(); render(); onOpen(S.sessions.get(j.id));
}
function closeLocal(sid) {
  S.sessions.delete(sid); S.tabs = S.tabs.filter((t) => t !== sid); if (S.ui.split === sid) S.ui.split = null;
  if (!S.tabs.length) { S.ui.browser = false; mb.browserClose(); }
  if (S.cur === sid) S.cur = null;
}
async function sendPrompt() {
  const s = sess(); if (!s || s.archived || s.sending) return;
  const text = s.draft.trim(); if (!text) return;
  const m = text.match(/^@([A-Za-z0-9_]+)/);
  const chat = !!m && people(s).some((p) => p.toLowerCase() === m[1].toLowerCase() && p !== s.j.agent);
  const hold = !chat && s.busy && s.j.role === "owner";
  if (!chat) {
    if (S.budget.stop && extrasExceeded(s.stats.hasCost ? s.stats.cost : null, s.stats.limits.length ? Math.max(...s.stats.limits.map((l) => l.pct)) : null)) { S.err = "Budget reached. Raise the limit in Usage to keep prompting."; return render(); }
    if (S.prefs.review === "manual" && s.canReview.size) { S.err = "Review the last run's changes first: Keep all or Undo all."; return render(); }
    if (s.j.role === "viewer") { S.err = "This link is watch-only. Start with @name to message someone."; return render(); }
    if (s.j.mode === "local" && S.agents[s.j.agent] !== "ready") { S.err = `local mode runs ${s.j.agent} on your machine, but it is ${S.agents[s.j.agent] || "still being checked"}`; return render(); }
  }
  S.err = ""; s.draft = ""; s.sel = 0; s.modeOpen = false;
  const body = chat || !s.attach.length ? text : `${text}\n\nAttached files:\n${s.attach.splice(0).join("\n")}`;
  (S.promptHist ||= []); if (!chat && S.promptHist[S.promptHist.length - 1] !== text) S.promptHist.push(text); S.hpos = null;
  if (hold) { s.queue.push(body); return render(); }
  // Show the message and the working state at once, like any chat: the relay's echo confirms it, a failure takes it back.
  const echo = chat || s.j.role === "owner" || s.j.mode === "local" ? { k: chat ? "chat" : "msg", who: s.me, text: body, mid: s.j.mid, pending: true } : null;
  const wasBusy = s.busy;
  if (echo) { s.lines.push(echo); if (!chat) s.busy = true; S.stick = true; }
  s.sending = true; render();
  try { await (chat ? mb.chat(s.j.id, body) : mb.prompt(s.j.id, body)); }
  catch (e) {
    if (echo) { s.lines = s.lines.filter((l) => l !== echo); s.busy = wasBusy; }
    if (!s.draft) s.draft = text;
    S.err = errMsg(e);
  }
  s.sending = false; render();
}
const copy = (t) => navigator.clipboard.writeText(t).catch(() => {});

const carryNames = (s) => s.room.members.filter((m) => m.mid !== s.j.mid && (m.role === "editor" || m.role === "viewer")).map((m) => base(m.name));
async function createNow(carryFrom) {
  if (S.agents[S.agent] !== "ready") { S.err = `${S.agent} is ${S.agents[S.agent] || "still being checked"} on this machine; the host runs the agent`; return render(); }
  try {
    const j = await mb.create({ agent: S.agent, mode: S.mode, folder: S.folder, access: S.access });
    if (carryFrom) mb.carry(carryFrom, j.id).catch((e) => { S.err = errMsg(e); render(); });
    await openJoined(j, { folder: S.folder, access: S.access });
  } catch (e) { fail(e); }
}
const acts = {
  start: () => { S.welcome = false; render(); },
  "clear-err": () => { S.err = ""; render(); },
  "copy-signin": () => { copy(S.signinUrl); S.urlCopied = true; render(); setTimeout(() => { S.urlCopied = false; render(); }, 1500); },
  "open-signin": () => mb.signinOpen(),
  signin: async () => {
    S.busyAuth = true; S.err = ""; S.signinUrl = ""; render();
    try { S.acct = await mb.signin(S.server); await refreshHistory(); S.agents = await mb.agents(); } catch (e) { S.err = errMsg(e); }
    S.busyAuth = false; S.signinUrl = ""; render();
  },
  redeem: async () => { try { S.acct = await mb.redeem(S.server, S.code); S.code = ""; S.err = ""; await refreshHistory(); } catch (e) { S.err = errMsg(e); } render(); },
  signout: async () => { await mb.signout(); S.server = (await mb.boot()).server; S.acct = null; S.sessions.clear(); S.tabs = []; S.cur = null; S.history = []; S.welcome = false; render(); },
  dashboard: () => mb.openAccount(),
  clear: () => { S.confirmClear = true; render(); },
  uninstall: () => { S.confirmUninstall = true; render(); },
  "uninstall-no": () => { S.confirmUninstall = false; render(); },
  "uninstall-yes": () => mb.uninstall(),
  "clear-no": () => { S.confirmClear = false; render(); },
  "clear-yes": async () => { await mb.clearLocal(); S.history = []; S.confirmClear = false; render(); },
  "home-tab": (d) => { S.homeTab = d.tab; S.err = ""; render(); },
  "agent-login": async (d, ev) => {
    ev.stopPropagation(); const a = d.agent;
    try {
      const how = await mb.agentLogin(a);
      if (how === "terminal") { S.err = "Antigravity signs in from a terminal: run `agy`, sign in, then come back."; const s = sess(); if (s && runsHere(s)) { S.ui.term = true; render(); runInTerminal("agy"); } return render(); }
      S.loggingIn[a] = true; S.err = ""; render();
    } catch (e) { fail(e); }
  },
  "pick-agent": (d) => { S.agent = d.agent; render(); },
  "pick-mode": (d) => { S.mode = d.mode; render(); },
  seg: (d) => {
    const s = sess();
    if (d.id === "access") S.access = d.key;
    else if (d.id === "look") { S.theme.mode = d.key; mb.setTheme(S.theme); applyTheme(); }
    else if (d.id === "sess-access" && s) { s.access = d.key; mb.setAccess(s.j.id, d.key); }
    else if (d.id === "inv" && s) { s.invRole = d.key; s.copied = false; }
    render();
  },
  "pick-folder": async () => {
    const s = sess();
    try { const f = await mb.pickFolder(s ? s.j.id : null); if (f) { if (s) s.folder = f; else S.folder = f; render(); } } catch (e) { fail(e); }
  },
  // Create is two steps when there are teammates in a session you own and have open: first ask, then create.
  create: () => {
    const from = [...S.sessions.values()].reverse().find((s) => s.j.role === "owner" && !s.archived && carryNames(s).length);
    if (from) { S.carry = { sid: from.j.id, title: tabTitle(from.j.id), names: carryNames(from) }; return render(); }
    return createNow(null);
  },
  "carry-yes": () => { const from = S.carry.sid; S.carry = null; return createNow(from); },
  "carry-no": () => { S.carry = null; return createNow(null); },
  "carry-cancel": () => { S.carry = null; render(); },
  join: async () => { try { await openJoined(await mb.join(S.link, S.name || S.acct.name)); S.link = ""; } catch (e) { fail(e); } },
  reopen: async (d) => { try { if (S.sessions.has(d.sid)) return acts.switch(d); await openJoined(await mb.reopen(d.sid)); } catch (e) { fail(e); } },
  switch: (d) => { S.cur = d.sid; S.err = ""; S.popup = null; render(); },
  "close-tab": async (d, ev) => { ev.stopPropagation(); await mb.close(d.sid); closeLocal(d.sid); render(); },
  home: () => { S.cur = null; S.err = ""; S.popup = null; mb.agents().then((a) => { S.agents = a; render(); }); render(); },
  popup: (d) => { S.popup = d.name; render(); },
  "popup-close": (d, ev, el) => { if (ev.target === el) { S.popup = null; render(); } },
  theme: (d) => { S.theme.family = FAMILIES[+d.i].name; mb.setTheme(S.theme); applyTheme(); render(); },
  "link-mins": (d) => { S.linkMins = +d.m; const s = sess(); if (s) { s.copied = false; s.shared = false; } render(); },
  invite: async () => { const s = sess(); try { copy(await mb.invite(s.j.id, s.invRole, S.linkMins)); s.copied = true; s.links.invite = { at: S.linkMins ? Date.now() + S.linkMins * 60000 : 0, role: s.invRole }; saveLinks(s); render(); } catch (e) { fail(e); } },
  "share-web": async () => { const s = sess(); try { copy(await mb.share(s.j.id, S.linkMins)); s.shared = true; s.links.web = { at: S.linkMins ? Date.now() + S.linkMins * 60000 : 0 }; saveLinks(s); render(); } catch (e) { fail(e); } },
  "revoke-web": async () => { const s = sess(); try { await mb.revokeShare(s.j.id); s.shared = false; delete s.links.web; saveLinks(s); render(); } catch (e) { fail(e); } },
  control: (d) => { mb.control(sess().j.id, d.action, d.mid, d.id || "").catch(fail); },
  volunteer: () => { const s = sess(); if (s.willing || S.agents[s.j.agent] === "ready") { s.willing = !s.willing; mb.willing(s.j.id, s.willing); render(); } },
  tool: (d) => { const s = sess(); s.open.has(d.id) ? s.open.delete(d.id) : s.open.add(d.id); render(); },
  stop: () => { mb.stop(sess().j.id); },
  send: () => sendPrompt(),
  "mode-menu": () => { const s = sess(); s.modeOpen = !s.modeOpen; render(); },
  "mode-pick": (d) => setPerm(sess(), d.key),
  "share-live": (d, ev) => { const s = sess(); s.share = ev.target.checked; render(); return mb.setShare(s.j.id, s.share).catch((e) => { s.share = false; fail(e); }); },
  "revoke-all": async () => { const s = sess(); try { await mb.revokeLinks(s.j.id); s.links = {}; saveLinks(s); s.shared = false; s.copied = false; S.err = ""; } catch (e) { S.err = errMsg(e); } render(); },
  unqueue: (d) => { sess().queue.splice(+d.i, 1); render(); },
  sugg: (d) => applySugg(+d.i),
  // Apps that predate in-app updating only know how to open the release page.
  "get-update": async () => {
    if (!mb.updateInstall) return mb.openRelease();
    S.updating = "0%"; render();
    try { await mb.updateInstall(); } catch (e) { S.err = errMsg(e); }
    S.updating = ""; render();
  },
  "ui-reload": () => mb.uiReload(),
  "dismiss-ui": () => { S.uiUpdate = false; render(); },
  "perm-answer": (d) => { const l = sess().lines.find((x) => x.k === "ask" && x.id === d.id); if (l) { l.state = d.how === "deny" ? "denied" : d.how === "always" ? "always" : "allowed"; render(); mb.permissionAnswer(S.cur, d.id, d.how).catch(fail); } },
  "dismiss-update": () => { S.update = null; render(); },
};
function applySugg(i) {
  const s = sess(), list = suggestions(s); if (!list[i]) return;
  s.draft = s.draft.replace(list[i][0].startsWith("@") ? /@[A-Za-z0-9_]*$/ : /[^\s]*$/, list[i][0] + " "); s.sel = 0; s.sugSig = "[]"; render();
  const ta = document.getElementById("prompt"); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

// Async actions can't be fired twice: while one is running its button shows a spinner and further clicks are ignored.
const inflight = new Set();
const keyOf = (el) => `${el.dataset.act}|${Object.values(el.dataset).join(",")}`;
function applyLoading() {
  if (!inflight.size) return;
  document.querySelectorAll("[data-act]").forEach((el) => { if (inflight.has(keyOf(el))) { el.classList.add("loading"); el.setAttribute("aria-busy", "true"); } });
}
document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a[data-link],a[data-path]");
  if (a) { ev.preventDefault(); if (a.dataset.link) openBrowserAt(a.dataset.link); else if (sess() && runsHere(sess())) openFile(a.dataset.path); return; }
  const s0 = sess();
  if (s0?.modeOpen && !ev.target.closest(".modemenu,[data-act=mode-menu]")) { s0.modeOpen = false; render(); }
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const fn = acts[el.dataset.act]; if (!fn) return;
  const key = keyOf(el);
  if (inflight.has(key) || el.disabled) return;
  const r = fn(el.dataset, ev, el);
  if (r && typeof r.then === "function") {
    inflight.add(key); applyLoading();
    r.catch(() => {}).finally(() => { inflight.delete(key); document.querySelectorAll(".loading[data-act]").forEach((x) => { if (!inflight.has(keyOf(x))) { x.classList.remove("loading"); x.removeAttribute("aria-busy"); } }); });
  }
});
document.addEventListener("input", (ev) => {
  const key = ev.target.dataset && ev.target.dataset.bind; if (!key) return;
  if (key === "draft") {
    // Typing must stay instant: only redraw when the picker's contents change, never for the keystroke itself.
    const s = sess(); s.draft = ev.target.value;
    const sig = JSON.stringify(suggestions(s)), moved = s.sel !== 0; s.sel = 0;
    autosize(ev.target);
    if (Date.now() - s.typedAt > 1000) { s.typedAt = Date.now(); mb.typing(s.j.id); }
    if (sig !== s.sugSig || moved) { s.sugSig = sig; schedule(); }
    return;
  }
  if (bindHook(key, ev.target.value)) return;
  S[key] = ev.target.value;
  if (key === "hsearch") schedule();
});
document.addEventListener("keydown", (ev) => {
  if (ev.target.id === "prompt") {
    const s = sess(), list = suggestions(s);
    if (ev.key === "Tab" && ev.shiftKey && runsHere(s) && s.j.role !== "viewer") { ev.preventDefault(); return setPerm(s, MODES[(MODES.findIndex((m) => m[0] === s.perm) + 1) % MODES.length][0]); }
    if (list.length && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) { ev.preventDefault(); s.sel = (s.sel + (ev.key === "ArrowDown" ? 1 : list.length - 1)) % list.length; return render(); }
    if (list.length && (ev.key === "Tab" || ev.key === "Enter") && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); return applySugg(Math.min(s.sel, list.length - 1)); }
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); return sendPrompt(); }
    const h = S.promptHist || [];
    if (!list.length && (ev.key === "ArrowUp" || ev.key === "ArrowDown") && h.length && (!s.draft || S.hpos != null)) {
      ev.preventDefault();
      S.hpos = ev.key === "ArrowUp" ? Math.max(0, (S.hpos ?? h.length) - 1) : (S.hpos ?? h.length) + 1;
      if (S.hpos >= h.length) { S.hpos = null; s.draft = ""; } else s.draft = h[S.hpos];
      return render();
    }
  }
  if (ev.key === "Escape") { const s = sess(); if (s?.modeOpen) { s.modeOpen = false; render(); } else if (S.popup) { S.popup = null; render(); } }
});

// ---- wiring ---------------------------------------------------------------------------------------------------------------------------
mb.onEvent((sid, ev) => { onEvent(sid, ev); schedule(); });
// Presence arrives every second; redraw only when something a person can see changed.
mb.onRoom((sid, room) => {
  const s = S.sessions.get(sid); if (!s) return;
  const sig = JSON.stringify([room.runner, room.busy, room.watchers, room.live, (room.members || []).map((m) => [m.mid, m.name, m.role, m.typing, m.willing])]);
  s.room = room;
  if (S.ui.live && room.live !== s.liveV) fetchLive(s);
  if (sig !== s.roomSig) { s.roomSig = sig; schedule(); }
});
const refreshAgents = () => mb.agents().then((a) => { S.agents = a; render(); });
mb.onLoginDone((a) => { S.loggingIn[a] = false; refreshAgents(); });
mb.onFocus((f) => { S.focused = f; if (f) refreshAgents(); }); // ponytail: also re-check after a terminal sign-in
mb.onUpdate((u) => { S.update = u.version; schedule(); });
mb.onLink(async (url) => {
  if (!url.startsWith("manybots://join/") || !S.acct) return;
  try { await openJoined(await mb.join(url, S.acct.name)); } catch (e) { fail(e); }
});

