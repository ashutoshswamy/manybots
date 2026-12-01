const { app, BrowserWindow, ipcMain, shell, dialog } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");
const os = require("os");
const store = require("./store");
const auth = require("./auth");
const relay = require("./relay");
const agent = require("./agent");
const runner = require("./runner");
const update = require("./update");
const updater = require("./updater");
const history = require("./history");
const models = require("./models");
const commands = require("./commands");
const extras = require("./extras");
const providers = require("./providers");
const files = require("./files");
const git = require("./git");
const undo = require("./undo");
const term = require("./term");
const browser = require("./browser");
const highlighter = require("./highlight");
const runcmd = require("./runcmd");

const DEFAULT_SERVER = process.env.MANYBOTS_SERVER || "https://manybots.online";
const AGENTS = ["claude", "codex", "antigravity"];
const MAX_TABS = 8;

let win, account = store.load(), hist = history.load();
const sessions = new Map(); // sid -> { api, joined, stop, ctx, poll }

const send = (ch, ...v) => win && !win.isDestroyed() && win.webContents.send(ch, ...v);
const publicAccount = () => account && { name: account.name, email: account.email, image: account.image, server: account.server };
const need = () => { if (!account) throw new Error("not signed in"); return account; };
const live = (sid) => { const s = sessions.get(sid); if (!s) throw new Error("session is closed"); return s; };

function open(joined, server, name, opts = {}) {
  if (sessions.has(joined.id)) return joined.id;
  if (sessions.size >= MAX_TABS) throw new Error("Eight sessions are open. Close a tab first.");
  const api = new relay.Api(server, joined);
  const ctx = { folder: () => s.folder, access: () => s.access, willing: () => s.willing, perm: () => s.perm, allow: () => s.allow, cap: () => s.cap, ask: (a) => askOwner(s, a), onDenials: (d) => send("approval", joined.id, d) };
  const s = { api, joined, ctx, folder: opts.folder || null, access: opts.access || "files", willing: false, typed: 0, perm: opts.perm || "edit", share: false, allow: [], cap: 0, asks: new Map() };
  const start = () => runner.sessionLoop(api, joined, ctx, (ev) => {
    if (ev.type === "user" && ev.text) hist = history.setTitle(hist, joined.id, ev.text);
    if (ev.type === "gone") { hist = history.remove(hist, joined.id); }
    send("event", joined.id, ev);
  });
  s.stop = start();
  // A reloaded interface starts empty: restarting the stream replays the whole transcript to it. Runs already claimed stay claimed.
  s.restart = () => { s.stop?.(); s.stop = start(); };
  // Presence poll: who is here, typing, running. Ends when the session does.
  s.poll = setInterval(async () => {
    try { send("room", joined.id, await api.post("presence", { typing: Date.now() - s.typed < 3000, willing: s.willing, cursor: null })); }
    catch (e) { if (String(e.message) === "session ended") clearInterval(s.poll); }
  }, 900);
  sessions.set(joined.id, s);
  republish(joined.id);
  hist = history.upsert(hist, { server, joined: { ...joined }, name, title: (hist.find((e) => e.joined.id === joined.id) || {}).title || "", ts: Date.now() });
  return joined.id;
}
/** The owner of a host-mode session tells the room what this machine's agent can do, for the guests' `/` picker. */
async function republish(sid) {
  const s = sessions.get(sid);
  if (!s || s.joined.role !== "owner" || s.joined.mode !== "host") return;
  try { s.api.post("commands", { catalog: await commands.discover(s.joined.agent, root(s)), access: s.access }).catch(() => {}); } catch {}
}
/** The folder the agent works in: the chosen one, or the per-session scratch folder. */
const root = (s) => s.folder || runner.workdir(s.joined.id);
const info = (id) => { const { joined } = sessions.get(id); return { ...joined, token: undefined }; };

function close(sid) {
  const s = sessions.get(sid); if (!s) return;
  denyAsks(s, "Session closed."); s.stop?.(); clearInterval(s.poll); setShare(s, false); runner.stop(sid); sessions.delete(sid);
}

/** The owner's terminal tail and browser snapshot, pushed to the room while sharing is on (about every 1.5 s, only what changed). */
function setShare(s, on) {
  on = !!on && s.joined.role !== "viewer";
  if (on === s.share) return;
  s.share = on; clearInterval(s.liveTimer);
  if (!on) { s.api.post("live", { on: false }).catch(() => {}); return; }
  let lastTerm = null, lastShot = 0, lastPost = 0, busy = false;
  s.liveTimer = setInterval(async () => {
    if (busy) return; busy = true;
    try {
      const body = {}, t = term.tail();
      if (t !== lastTerm) { body.term = lastTerm = t; }
      if (Date.now() - lastShot > 3000) { const b = await browser.snapshot(); lastShot = Date.now(); if (b) Object.assign(body, b); }
      // Nothing new still posts every 8 s: the relay forgets a view that goes quiet for 20 s.
      if (Object.keys(body).length || Date.now() - lastPost > 8000) { lastPost = Date.now(); await s.api.post("live", body); }
    } catch {} finally { busy = false; }
  }, 1500);
}
// The interface comes from the website (see loadUI), so every call is checked: only our own pages may use the bridge.
const uiServer = () => (account?.server || DEFAULT_SERVER).replace(/\/+$/, "");
function trusted(e) {
  const u = e.senderFrame?.url || "";
  if (u.startsWith(pathToFileURL(__dirname).href)) return true;
  try { const p = new URL(u), o = new URL(uiServer()); return p.origin === o.origin && p.pathname.startsWith("/ui/"); } catch { return false; }
}
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!trusted(e)) throw new Error("untrusted sender"); return fn(...a); });

// Claude asks before an action in Manual and Auto mode. The owner answers in the window; "always" remembers it for the session.
const allowEntry = (a) => (a.tool === "Bash" && a.input?.command ? `Bash(${a.input.command})` : a.tool);
function askOwner(s, a) {
  if (s.allow.includes(allowEntry(a))) return Promise.resolve({ allow: true });
  return new Promise((res) => { s.asks.set(a.id, { res, entry: allowEntry(a) }); send("permission", s.joined.id, a); });
}
function denyAsks(s, message) { for (const { res } of s.asks.values()) res({ allow: false, message }); s.asks.clear(); }
handle("permission-answer", (sid, id, decision) => {
  const s = live(sid), q = s.asks.get(id); if (!q) return;
  s.asks.delete(id);
  if (decision === "always") s.allow = [...new Set([...s.allow, q.entry])];
  q.res(decision === "deny" ? { allow: false, message: "The owner denied this action." } : { allow: true });
});
handle("set-cap", (sid, usd) => { live(sid).cap = Math.max(0, +usd || 0); });


handle("boot", () => ({
  account: publicAccount(), theme: history.loadTheme(), history: hist.map(({ joined, ...e }) => ({ ...e, joined: { ...joined, token: undefined } })),
  server: account?.server || DEFAULT_SERVER, platform: process.platform, version: app.getVersion(),
  open: [...sessions.keys()],
}));
handle("agents", async () => Object.fromEntries(await Promise.all(AGENTS.map(async (a) => [a, await agent.check(a).catch(() => "not logged in")]))));
// Sign in to an agent CLI: its own login opens the browser page. Antigravity has no such command, so it needs a terminal.
const logins = new Map();
handle("agent-login", (a) => {
  if (a === "antigravity") return "terminal";
  const bin = agent.find(a); if (!bin) throw new Error(`${a} is not installed`);
  if (logins.has(a)) return "running";
  const dirs = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
  const c = require("./agent-bin").spawnBin(bin, a === "claude" ? ["auth", "login"] : ["login"], { stdio: "ignore", env: { ...process.env, PATH: [process.env.PATH, ...dirs].filter(Boolean).join(path.delimiter) } });
  const done = () => { clearTimeout(t); if (logins.delete(a)) send("agent-login-done", a); };
  const t = setTimeout(() => c.kill(), 5 * 60000);
  c.on("exit", done); c.on("error", done);
  logins.set(a, c);
  return "started";
});
handle("set-theme", (t) => history.saveTheme(t));

let signinUrl = null;
handle("signin-open", () => { if (signinUrl) shell.openExternal(signinUrl); });
// An installed app signs in on the real site. A leftover localhost address (from a dev account) is not honoured there.
const isLocal = (u) => { try { return /^(localhost|127\.0\.0\.1)$/.test(new URL(u).hostname); } catch { return false; } };
const pickServer = (s) => { s = (s || DEFAULT_SERVER).trim().replace(/\/+$/, ""); return app.isPackaged && isLocal(s) && !isLocal(DEFAULT_SERVER) ? DEFAULT_SERVER : s; };
handle("signin", async (server) => {
  server = pickServer(server);
  const h = await auth.listen();
  signinUrl = `${server}/auth/desktop?port=${h.port}&state=${h.state}`;
  send("signin-url", signinUrl); // shown in the window so it can be copied if the browser does not open
  shell.openExternal(signinUrl);
  const code = await h.wait(server, 300000);
  if (!code) throw new Error("sign-in timed out");
  account = await auth.exchange(server, code); store.save(account);
  return publicAccount();
});
handle("redeem", async (server, input) => {
  const code = auth.codeOf(input);
  if (!code) throw new Error("that is not a sign-in code");
  account = await auth.exchange((server || DEFAULT_SERVER), code); store.save(account);
  return publicAccount();
});
handle("signout", () => { [...sessions.keys()].forEach(close); account = null; store.clear(); });
// Uninstall (macOS has no uninstaller): erase local data, move the app to the Trash and quit. Project folders are not touched.
handle("uninstall", async () => {
  const data = [require("./datadir"), path.join(os.tmpdir(), "manybots"), app.getPath("userData")];
  if (app.isPackaged && process.platform === "darwin") {
    const bundle = path.resolve(app.getPath("exe"), "../../..");
    if (bundle.endsWith(".app")) await shell.trashItem(bundle);
  }
  // The window's own files are in use until we exit, so the rest is removed just after.
  require("child_process").spawn("sh", ["-c", 'sleep 1; for d in "$@"; do rm -rf "$d"; done', "sh", ...data], { detached: true, stdio: "ignore" }).unref();
  app.quit();
});
handle("clear-local", () => { history.wipe(); models.reset(); hist = []; });

handle("create", async ({ agent: a, mode, folder, access, perm }) => {
  const acc = need();
  const j = await relay.create(acc.server, acc.token, a, mode);
  open(j, acc.server, acc.name, { folder, access, perm });
  return info(j.id);
});
handle("join", async (link, name) => {
  const acc = need();
  const j = await relay.join(acc.server, acc.token, link, name || acc.name);
  open(j, acc.server, name || acc.name);
  return info(j.id);
});
handle("reopen", (sid) => {
  if (sessions.has(sid)) { sessions.get(sid).restart(); return info(sid); }
  const e = hist.find((x) => x.joined.id === sid);
  if (!e) throw new Error("session not found");
  open(e.joined, e.server, e.name);
  return info(sid);
});
handle("close", (sid) => close(sid));
handle("forget", (sid) => { close(sid); hist = history.remove(hist, sid); });

/** Offer this session's guests a place in the new session `to`. Each guest's app gets a one-person invite. */
handle("carry", (sid, to) => live(sid).api.post("carry", { to }));
handle("prompt", (sid, text) => live(sid).api.send(text, false));
handle("chat", (sid, text) => live(sid).api.send(text, true));
handle("stop", (sid) => { const s = sessions.get(sid); if (s) denyAsks(s, "Stopped."); runner.stop(sid); });
handle("typing", (sid) => { const s = sessions.get(sid); if (s) s.typed = Date.now(); });
handle("willing", (sid, on) => { live(sid).willing = !!on; });
handle("invite", (sid, role, minutes) => live(sid).api.invite(role, minutes));
handle("share", async (sid, minutes) => { const a = live(sid).api; return `${a.base}/watch/${(await a.post("share", { minutes })).token}`; });
const revoke = async (a, what) => {
  const r = await fetch(`${a.base}/api/sessions/${a.sid}/${what}`, { method: "DELETE", headers: { authorization: `Bearer ${a.j.token}` }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(await r.text());
};
handle("revoke-share", (sid) => revoke(live(sid).api, "share"));
// Every link at once: invite links and the read-only page. The read-only page may simply not exist, which is fine.
handle("revoke-links", async (sid) => { const a = live(sid).api; await revoke(a, "invites"); await revoke(a, "share").catch(() => {}); });
handle("control", (sid, action, mid, id) => live(sid).api.post("control", { action, mid, id }));
// Manual approval of agent actions (Claude): what the owner allowed so far is kept for the session.
handle("set-perm", (sid, p) => { const s = live(sid); if (["manual", "edit", "plan", "auto"].includes(p)) { s.perm = p; if (p !== "manual") s.allow = []; } });
handle("set-share", (sid, on) => setShare(live(sid), on));
handle("live-get", async (sid) => {
  const a = live(sid).api, r = await fetch(`${a.base}/api/sessions/${a.sid}/live`, { headers: { authorization: `Bearer ${a.j.token}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
});
handle("highlight", (code, lang) => highlighter.highlight(code, lang).catch(() => null));
handle("allow-tools", (sid, entries) => { const s = live(sid); s.allow = [...new Set([...s.allow, ...entries.filter((e) => typeof e === "string" && e.length < 500)])]; });
handle("set-access", (sid, a) => { if (["files", "web", "everything"].includes(a)) { live(sid).access = a; republish(sid); } });
handle("pick-folder", async (sid) => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
  if (r.canceled) return null;
  if (sid) { live(sid).folder = r.filePaths[0]; republish(sid); }
  return r.filePaths[0];
});
handle("open-account", () => { const a = need(); shell.openExternal(`${a.server.replace(/\/+$/, "")}/dashboard`); });

// ---- model and run controls ----
handle("models-options", (a) => models.options(a));
handle("models-settings", (a) => models.settings(a));
handle("models-update", (a, p) => models.update(a, p));

// ---- commands and tools ----
handle("catalog", (sid) => { const s = live(sid); return commands.discover(s.joined.agent, root(s)); });
handle("commands-scan", (a) => commands.scan(a));

// ---- files ----
handle("files-root", (sid) => root(live(sid)));
handle("files-list", (sid, rel) => files.list(root(live(sid)), rel));
handle("files-read", (sid, rel) => files.read(root(live(sid)), rel));
handle("files-write", (sid, rel, text) => files.write(root(live(sid)), rel, text));

// ---- git ----
handle("git-status", (sid) => git.status(root(live(sid))));
handle("git-commit", (sid, m) => git.commit(root(live(sid)), m));
handle("git-push", (sid) => git.push(root(live(sid))));

// ---- review and undo ----
handle("undo-paths", (sid) => undo.paths(sid));
handle("undo-keep", (sid, p) => undo.accept(sid, p));
handle("undo-reject", (sid, p) => undo.reject(sid, p));
handle("undo-last", (sid) => undo.undoLast(sid));
handle("undo-has", (sid) => undo.hasLast(sid));

// ---- usage, budget, saved prompts ----
handle("usage-scan", () => providers.scan());
handle("prefs-get", () => extras.prefs.load());
handle("prefs-set", (p) => extras.prefs.save(p));
handle("budget-get", () => extras.budget.load());
handle("budget-set", (b) => extras.budget.save(b));
handle("prompts-get", () => extras.prompts());
handle("prompts-set", (v) => extras.savePrompts(v));
handle("index-get", () => extras.loadIndex());
handle("index-set", (m) => extras.saveIndex(m));

// ---- attachments ----
handle("attach", async () => { const r = await dialog.showOpenDialog(win, { properties: ["openFile", "multiSelections"] }); return r.canceled ? [] : r.filePaths; });

// ---- shells ----
handle("term-open", (sid, cols, rows) => term.open(sid && sessions.has(sid) ? root(sessions.get(sid)) : null, cols, rows, (id, d) => send("term-data", id, d), (id) => send("term-exit", id)));
handle("term-write", (id, d) => term.write(id, d));
handle("term-resize", (id, c, r) => term.resize(id, c, r));
handle("term-close", (id) => term.close(id));

// ---- built-in browser ----
handle("browser-open", (url) => browser.open(win, url, (st) => send("browser-state", st)));
handle("run-detect", (sid) => runcmd.detect(root(live(sid))));
handle("browser-preview-file", (sid, rel) => browser.previewFile(win, files.inside(root(live(sid)), rel), (st) => send("browser-state", st)));
handle("browser-preview", (html) => browser.preview(win, html, (st) => send("browser-state", st)));
handle("browser-bounds", (r) => browser.setBounds(r));
handle("browser-visible", (on) => browser.visible(on));
handle("browser-nav", (a, url) => browser.nav(a, url));
handle("browser-close", () => browser.close());

// manybots://join/<token> links: one instance, links forwarded to the window.
const link = (argv) => argv.find((a) => a.startsWith("manybots://"));
const deliver = (url) => url && send("link", url);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAsDefaultProtocolClient("manybots");
app.on("second-instance", (_e, argv) => { if (win) { win.restore(); win.focus(); } deliver(link(argv)); });
app.on("open-url", (e, url) => { e.preventDefault(); deliver(url); });

// Tell the window when a newer release exists; the button opens the release page. Rechecked every 6 hours.
let available = null;
const recheck = async () => { available = (await update.check(app.getVersion())) || available; if (available) send("update", { version: available.version }); };
handle("update", () => available && { version: available.version });
// Download, verify and install: only a file signed with the release key is installed. Anything that fails falls back to the release page.
handle("update-install", async () => {
  if (!available) return;
  try { await updater.apply(await updater.stage(available, (p) => send("update-progress", p))); }
  catch (e) { shell.openExternal(available.url); throw new Error(`Could not update automatically (${e.message}). The download page is open instead.`); }
});
handle("open-release", () => available && shell.openExternal(available.url));

// The interface is served by the website (/ui/) so a deploy reaches every install; the copy bundled in the app is the offline fallback.
// Only https (or localhost for development) is loaded. The page is polled for a newer version every few minutes and on focus.
let uiVersion = null;
const uiFetch = async () => {
  const o = new URL(uiServer());
  if (o.protocol !== "https:" && !/^(localhost|127\.0\.0\.1)$/.test(o.hostname)) throw new Error("insecure interface server");
  const r = await fetch(`${o.origin}/ui/version.json`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()).v;
};
async function loadUI() {
  try { uiVersion = await uiFetch(); await win.loadURL(`${new URL(uiServer()).origin}/ui/index.html`); }
  catch { uiVersion = null; await win.loadFile("index.html"); }
}
async function uiCheck() {
  try {
    const v = await uiFetch(), local = win.webContents.getURL().startsWith("file:");
    if (v && (local || (uiVersion && v !== uiVersion))) send("ui-update", v);
  } catch {}
}
handle("ui-reload", async () => { await loadUI(); });
handle("ui-version", () => uiVersion);

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 560, minHeight: 480, backgroundColor: "#131316",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("did-fail-load", (_e, code, _d, _u, main) => { if (main && code !== -3 && win.webContents.getURL().startsWith("http")) win.loadFile("index.html"); }); // lost the site mid-load: fall back to the bundled copy
  win.on("focus", () => send("focus", true)); win.on("blur", () => send("focus", false));
  loadUI();
  setInterval(uiCheck, 3 * 60000); win.on("focus", uiCheck);
  win.webContents.once("did-finish-load", () => deliver(link(process.argv)));
  setTimeout(recheck, 3000); setInterval(recheck, 6 * 3600 * 1000);
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => term.closeAll());
