// Where the agent CLIs live and whether they are signed in.
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const binOf = (a) => (a === "antigravity" ? "agy" : a);

// A GUI app doesn't inherit the shell PATH, so look in the usual install spots too.
function find(agent) {
  const bin = binOf(agent), home = os.homedir();
  const dirs = [...(process.env.PATH || "").split(path.delimiter), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin",
    path.join(home, ".local/bin"), path.join(home, ".npm-global/bin")];
  const names = process.platform === "win32" ? [`${bin}.exe`, `${bin}.cmd`] : [bin];
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch {}
  }
  return null;
}

const run1 = (bin, args) => new Promise((res) =>
  execFile(bin, args, { timeout: 15000 }, (_e, out, err) => res(`${out}${err}`)));

/** "ready" | "not logged in" | "not installed" */
async function check(agent) {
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

module.exports = { find, check, binOf };
