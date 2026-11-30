// Same ~/.manybots/account.json the Rust app uses, so signing in on either signs in both.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = path.join(os.homedir(), ".manybots");
const file = path.join(dir, "account.json");

function load() {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}
function save(a) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(a), { mode: 0o600 });
  fs.chmodSync(file, 0o600); // owner-only even if the file already existed
}
function clear() { fs.rmSync(file, { force: true }); }

module.exports = { load, save, clear };
