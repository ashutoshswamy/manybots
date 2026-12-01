// The built-in browser: a web view docked inside the window, positioned over a placeholder the window draws.
// The Rust app had this on macOS only (wry); here it works everywhere. Only http(s) pages load, with no access to the app.
const { WebContentsView, shell } = require("electron");
const fs = require("fs"), os = require("os"), path = require("path");

let view = null, win = null, onState = () => {};

function clean(input) {
  let u = String(input || "").trim(); if (!u) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = /^(localhost|\d+\.\d+\.\d+\.\d+)(:|\/|$)/.test(u) ? `http://${u}` : u.includes(".") && !u.includes(" ") ? `https://${u}` : `https://duckduckgo.com/?q=${encodeURIComponent(u)}`;
  try { const p = new URL(u); return p.protocol === "http:" || p.protocol === "https:" ? p.href : null; } catch { return null; }
}

function ensure(w, report) {
  if (view) return view;
  win = w; onState = report;
  view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: "persist:browser" } });
  const wc = view.webContents;
  const push = () => onState({ url: wc.getURL(), title: wc.getTitle(), back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward(), loading: wc.isLoading() });
  for (const e of ["did-navigate", "did-navigate-in-page", "page-title-updated", "did-start-loading", "did-stop-loading"]) wc.on(e, push);
  wc.setWindowOpenHandler(({ url }) => { const c = clean(url); if (c) wc.loadURL(c); return { action: "deny" }; }); // new windows load in place
  win.contentView.addChildView(view);
  return view;
}

function open(w, url, report) {
  const v = ensure(w, report), c = clean(url);
  if (c) v.webContents.loadURL(c);
  v.setVisible(true);
}
/** A chat code block (html/svg) shown as a page. Written to a temp file; the page gets no access to the app. */
function preview(w, html, report) {
  const dir = path.join(os.tmpdir(), "manybots-preview"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${Date.now()}.html`); fs.writeFileSync(f, String(html).slice(0, 2e6));
  const v = ensure(w, report); v.webContents.loadFile(f); v.setVisible(true);
}
/** A page from the working folder (index.html), loaded as a file so its own scripts and styles resolve. */
function previewFile(w, full, report) { const v = ensure(w, report); v.webContents.loadFile(full); v.setVisible(true); }
const setBounds = (r) => { if (view) view.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) }); };
const visible = (on) => view?.setVisible(!!on);
function nav(action, url) {
  if (!view) return;
  const wc = view.webContents;
  if (action === "back") wc.navigationHistory.goBack(); else if (action === "forward") wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload(); else if (action === "go") { const c = clean(url); if (c) wc.loadURL(c); }
  else if (action === "external") { const c = clean(wc.getURL()); if (c) shell.openExternal(c); }
}
function close() {
  if (!view) return;
  try { win.contentView.removeChildView(view); view.webContents.close(); } catch {}
  view = null;
}

/** What a teammate may see of the page: address, title and a small JPEG of it. Null when no page is open. */
async function snapshot() {
  if (!view) return null;
  const wc = view.webContents;
  try {
    const img = await wc.capturePage();
    const small = img.getSize().width > 900 ? img.resize({ width: 900 }) : img;
    return { url: wc.getURL(), title: wc.getTitle(), shot: `data:image/jpeg;base64,${small.toJPEG(55).toString("base64")}` };
  } catch { return { url: wc.getURL(), title: wc.getTitle(), shot: "" }; }
}

module.exports = { previewFile, preview, open, setBounds, visible, nav, close, clean, snapshot };
