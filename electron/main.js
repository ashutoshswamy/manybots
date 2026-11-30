const { app, BrowserWindow, ipcMain, shell, dialog } = require("electron");
const path = require("path");
const store = require("./store");
const auth = require("./auth");
const relay = require("./relay");
const agent = require("./agent");
const runner = require("./runner");
const update = require("./update");
const history = require("./history");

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
  const ctx = { folder: () => s.folder, access: () => s.access, willing: () => s.willing };
  const s = { api, joined, ctx, folder: opts.folder || null, access: opts.access || "files", willing: false, typed: 0 };
  s.stop = runner.sessionLoop(api, joined, ctx, (ev) => {
    if (ev.type === "user" && ev.text) hist = history.setTitle(hist, joined.id, ev.text);
    if (ev.type === "gone") { hist = history.remove(hist, joined.id); }
    send("event", joined.id, ev);
  });
  // Presence poll: who is here, typing, running. Ends when the session does.
  s.poll = setInterval(async () => {
    try { send("room", joined.id, await api.post("presence", { typing: Date.now() - s.typed < 3000, willing: s.willing, cursor: null })); }
    catch (e) { if (String(e.message) === "session ended") clearInterval(s.poll); }
  }, 900);
  sessions.set(joined.id, s);
  hist = history.upsert(hist, { server, joined: { ...joined }, name, title: (hist.find((e) => e.joined.id === joined.id) || {}).title || "", ts: Date.now() });
  return joined.id;
}
const info = (id) => { const { joined } = sessions.get(id); return { ...joined, token: undefined }; };

function close(sid) {
  const s = sessions.get(sid); if (!s) return;
  s.stop?.(); clearInterval(s.poll); runner.stop(sid); sessions.delete(sid);
}

const handle = (ch, fn) => ipcMain.handle(ch, (_e, ...a) => fn(...a));

handle("boot", () => ({
  account: publicAccount(), theme: history.loadTheme(), history: hist.map(({ joined, ...e }) => ({ ...e, joined: { ...joined, token: undefined } })),
  server: account?.server || DEFAULT_SERVER, platform: process.platform, version: app.getVersion(),
}));
handle("agents", async () => Object.fromEntries(await Promise.all(AGENTS.map(async (a) => [a, await agent.check(a)]))));
handle("set-theme", (t) => history.saveTheme(t));

handle("signin", async (server) => {
  server = (server || DEFAULT_SERVER).trim().replace(/\/+$/, "");
  const h = await auth.listen();
  shell.openExternal(`${server}/auth/desktop?port=${h.port}&state=${h.state}`);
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
handle("clear-local", () => { history.wipe(); hist = []; });

handle("create", async ({ agent: a, mode, folder, access }) => {
  const acc = need();
  const j = await relay.create(acc.server, acc.token, a, mode);
  open(j, acc.server, acc.name, { folder, access });
  return info(j.id);
});
handle("join", async (link, name) => {
  const acc = need();
  const j = await relay.join(acc.server, acc.token, link, name || acc.name);
  open(j, acc.server, name || acc.name);
  return info(j.id);
});
handle("reopen", (sid) => {
  const e = hist.find((x) => x.joined.id === sid);
  if (!e) throw new Error("session not found");
  open(e.joined, e.server, e.name);
  return info(sid);
});
handle("close", (sid) => close(sid));
handle("forget", (sid) => { close(sid); hist = history.remove(hist, sid); });

handle("prompt", (sid, text) => live(sid).api.send(text, false));
handle("chat", (sid, text) => live(sid).api.send(text, true));
handle("stop", (sid) => runner.stop(sid));
handle("typing", (sid) => { const s = sessions.get(sid); if (s) s.typed = Date.now(); });
handle("willing", (sid, on) => { live(sid).willing = !!on; });
handle("invite", (sid, role, minutes) => live(sid).api.invite(role, minutes));
handle("share", async (sid, minutes) => { const a = live(sid).api; return `${a.base}/watch/${(await a.post("share", { minutes })).token}`; });
handle("revoke-share", async (sid) => {
  const a = live(sid).api;
  const r = await fetch(`${a.base}/api/sessions/${a.sid}/share`, { method: "DELETE", headers: { authorization: `Bearer ${a.j.token}` } });
  if (!r.ok) throw new Error(await r.text());
});
handle("control", (sid, action, mid, id) => live(sid).api.post("control", { action, mid, id }));
handle("set-access", (sid, a) => { if (["files", "web", "everything"].includes(a)) live(sid).access = a; });
handle("pick-folder", async (sid) => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
  if (r.canceled) return null;
  if (sid) live(sid).folder = r.filePaths[0];
  return r.filePaths[0];
});
handle("open-account", () => { const a = need(); shell.openExternal(`${a.server.replace(/\/+$/, "")}/dashboard`); });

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
handle("open-release", () => available && shell.openExternal(available.url));

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 560, minHeight: 480, backgroundColor: "#131316",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("focus", () => send("focus", true)); win.on("blur", () => send("focus", false));
  win.loadFile("index.html");
  win.webContents.once("did-finish-load", () => deliver(link(process.argv)));
  setTimeout(recheck, 3000); setInterval(recheck, 6 * 3600 * 1000);
});
app.on("window-all-closed", () => app.quit());
