// Shells inside the window: one pty per tab, rendered by xterm.js in the window. Port of desktop/src/terminal.rs.
const os = require("os");
const pty = require("@lydell/node-pty");

const terms = new Map(); // id -> pty
let next = 1;

/** Start a shell in `cwd`. `onData(id, chunk)` and `onExit(id)` report back to the window. */
function open(cwd, cols, rows, onData, onExit) {
  const shell = process.platform === "win32" ? process.env.COMSPEC || "powershell.exe" : process.env.SHELL || "/bin/sh";
  const id = next++;
  const p = pty.spawn(shell, process.platform === "win32" ? [] : ["-l"], {
    name: "xterm-256color", cols: cols || 80, rows: rows || 24, cwd: cwd || os.homedir(), env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
  });
  p.onData((d) => onData(id, d));
  p.onExit(() => { terms.delete(id); onExit(id); });
  terms.set(id, p);
  return id;
}
const write = (id, data) => terms.get(id)?.write(data);
const resize = (id, cols, rows) => { try { terms.get(id)?.resize(Math.max(2, cols), Math.max(1, rows)); } catch {} };
const close = (id) => { const p = terms.get(id); terms.delete(id); try { p?.kill(); } catch {} };
const closeAll = () => [...terms.keys()].forEach(close);

module.exports = { open, write, resize, close, closeAll };
