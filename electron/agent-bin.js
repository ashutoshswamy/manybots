// Where the agent CLIs live and whether they are signed in.
const { execFile, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const binOf = (a) => (a === "antigravity" ? "agy" : a);

// A GUI app doesn't inherit the shell PATH, so look in the usual install spots too.
function find(agent) {
  const bin = binOf(agent), home = os.homedir();
  const win = process.platform === "win32", env = process.env;
  const dirs = [...(env.PATH || env.Path || "").split(path.delimiter), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin",
    path.join(home, ".local/bin"), path.join(home, ".npm-global/bin"),
    ...(win ? [env.APPDATA && path.join(env.APPDATA, "npm"), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", bin), env.ProgramFiles && path.join(env.ProgramFiles, "nodejs"), path.join(home, ".local", "bin"), path.join(home, "AppData", "Roaming", "npm")].filter(Boolean) : [])];
  const names = win ? [`${bin}.exe`, `${bin}.cmd`, `${bin}.bat`] : [bin];
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch {}
  }
  return null;
}

/** Windows cannot run .cmd/.bat files directly (Node refuses, to stop argument injection), so go through cmd.exe with each
 *  argument quoted. Everywhere else the file runs as is. */
function launch(bin, args, opts = {}) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(bin)) {
    const q = (a) => `"${String(a).replace(/[\r\n]+/g, " ").replace(/"/g, '\\"').replace(/%/g, "%%")}"`;
    return [process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${[bin, ...args].map(q).join(" ")}"`], { ...opts, windowsVerbatimArguments: true, windowsHide: true }];
  }
  return [bin, args, { ...opts, windowsHide: true }];
}
const spawnBin = (bin, args, opts) => spawn(...launch(bin, args, opts));
const execBin = (bin, args, opts, cb) => execFile(...launch(bin, args, opts), cb);

const run1 = (bin, args) => new Promise((res) => {
  try { execBin(bin, args, { timeout: 15000 }, (_e, out, err) => res(`${out || ""}${err || ""}`)); } catch { res(""); }
});

/** "ready" | "not logged in" | "not installed" */
async function check(agent) {
  try { return await check1(agent); } catch { return "not logged in"; }
}
async function check1(agent) {
  const bin = find(agent);
  if (!bin) return "not installed";
  if (agent === "antigravity")
    return fs.existsSync(path.join(os.homedir(), ".gemini/antigravity-cli")) ? "ready" : "not logged in";
  const text = await run1(bin, agent === "claude" ? ["auth", "status"] : ["login", "status"]);
  let ok;
  if (agent === "claude") { try { ok = JSON.parse(text).loggedIn === true; } catch { ok = false; } }
  else ok = text.includes("Logged in");
  return ok ? "ready" : "not logged in";
}

module.exports = { find, check, binOf, launch, spawnBin, execBin };
