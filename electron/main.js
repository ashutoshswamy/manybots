const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("path");
const store = require("./store");
const auth = require("./auth");
const relay = require("./relay");
const agent = require("./agent");
const runner = require("./runner");
const update = require("./update");

const SERVER = process.env.MANYBOTS_SERVER || "http://localhost:3000";
const AGENTS = ["claude", "codex", "antigravity"];

let win, account = store.load(), live = null; // live: { api, joined, stopEvents }
let folder = null, access = "files";

const send = (ch, v) => win && !win.isDestroyed() && win.webContents.send(ch, v);
const publicAccount = () => account && { name: account.name, email: account.email, image: account.image, server: account.server };

function open(joined, server) {
  live?.stopEvents?.();
  const api = new relay.Api(server, joined);
  const ctx = { folder: () => folder, access: () => access, willing: () => false };
  const stopEvents = runner.sessionLoop(api, joined, ctx, (ev) => send("event", ev));
  live = { api, joined, stopEvents };
  return { id: joined.id, role: joined.role, agent: joined.agent, mode: joined.mode };
}

ipcMain.handle("account", () => publicAccount());
ipcMain.handle("agents", async () => Object.fromEntries(await Promise.all(AGENTS.map(async (a) => [a, await agent.check(a)]))));

ipcMain.handle("signin", async () => {
  const h = await auth.listen();
  shell.openExternal(`${SERVER}/auth/desktop?port=${h.port}&state=${h.state}`);
  const code = await h.wait(SERVER, 300000);
  if (!code) throw new Error("sign-in timed out");
  account = await auth.exchange(SERVER, code);
  store.save(account);
  return publicAccount();
});
ipcMain.handle("signout", () => { live?.stopEvents?.(); live = null; account = null; store.clear(); });

ipcMain.handle("create", async (_e, agentName, mode = "host") => {
  if (!account) throw new Error("not signed in");
  return open(await relay.create(account.server, account.token, agentName, mode), account.server);
});
ipcMain.handle("join", async (_e, link) => {
  if (!account) throw new Error("not signed in");
  return open(await relay.join(account.server, account.token, link, account.name), account.server);
});
ipcMain.handle("invite", (_e, role = "editor", minutes = 60) => live.api.invite(role, minutes));
ipcMain.handle("prompt", (_e, text) => live.api.send(text, false));
ipcMain.handle("chat", (_e, text) => live.api.send(text, true));
ipcMain.handle("stop", () => live && runner.stop(live.api.sid));
ipcMain.handle("set-access", (_e, a) => { if (["files", "web", "everything"].includes(a)) access = a; });
ipcMain.handle("pick-folder", async () => {
  const { dialog } = require("electron");
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
  if (!r.canceled) folder = r.filePaths[0];
  return folder;
});

// manybots://join/<token> links: one instance, links forwarded to the window.
const link = (argv) => argv.find((a) => a.startsWith("manybots://"));
const deliver = (url) => url && send("link", url);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAsDefaultProtocolClient("manybots");
app.on("second-instance", (_e, argv) => { if (win) { win.restore(); win.focus(); } deliver(link(argv)); });
app.on("open-url", (e, url) => { e.preventDefault(); deliver(url); });

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1100, height: 760, backgroundColor: "#0e0e10",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile("index.html");
  win.webContents.once("did-finish-load", () => deliver(link(process.argv)));
});
// Tell the window when a newer release exists; the button opens the release page. Rechecked every 6 hours.
let available = null;
const recheck = async () => { available = (await update.check(app.getVersion())) || available; if (available) send("update", { version: available.version }); };
ipcMain.handle("update", () => available && { version: available.version });
ipcMain.handle("open-release", () => available && shell.openExternal(available.url));
app.whenReady().then(() => { setTimeout(recheck, 3000); setInterval(recheck, 6 * 3600 * 1000); });

app.on("window-all-closed", () => app.quit());
