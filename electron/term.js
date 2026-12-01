// Shells inside the window: one pty per tab, rendered by xterm.js in the window. Port of desktop/src/terminal.rs.
const os = require("os");
const pty = require("@lydell/node-pty");

const terms = new Map(); // id -> pty
const tails = new Map(); // id -> last ~12KB of output, for the live view teammates may be given
let next = 1, lastActive = 0;

/** Start a shell in `cwd`. `onData(id, chunk)` and `onExit(id)` report back to the window. */
function open(cwd, cols, rows, onData, onExit) {
  const shell = process.platform === "win32" ? process.env.COMSPEC || "powershell.exe" : process.env.SHELL || "/bin/sh";
  const id = next++;
  const p = pty.spawn(shell, process.platform === "win32" ? [] : ["-l"], {
    name: "xterm-256color", cols: cols || 80, rows: rows || 24, cwd: cwd || os.homedir(), env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
  });
  p.onData((d) => {
    let t = (tails.get(id) || "") + d;
    if (t.length > 12000) { t = t.slice(-12000); t = t.slice(t.indexOf("\n") + 1); }
    tails.set(id, t); lastActive = id; onData(id, d);
  });
  p.onExit(() => { terms.delete(id); tails.delete(id); onExit(id); });
  terms.set(id, p);
  return id;
}
const write = (id, data) => terms.get(id)?.write(data);
const resize = (id, cols, rows) => { try { terms.get(id)?.resize(Math.max(2, cols), Math.max(1, rows)); } catch {} };
const tail = () => tails.get(terms.has(lastActive) ? lastActive : [...terms.keys()].pop()) || "";
const close = (id) => { const p = terms.get(id); terms.delete(id); tails.delete(id); try { p?.kill(); } catch {} };
const closeAll = () => [...terms.keys()].forEach(close);

module.exports = { open, write, resize, close, closeAll, tail };
