// Where this app keeps its data. It has its own folder, so uninstalling it never removes the Rust app's ~/.manybots.
// The first run copies what the Rust app left there (sign-in, session list, settings) once; after that the two do not share files.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = path.join(os.homedir(), ".manybots-app"), legacy = path.join(os.homedir(), ".manybots");
if (!fs.existsSync(dir) && fs.existsSync(legacy)) {
  try { fs.cpSync(legacy, dir, { recursive: true }); try { fs.chmodSync(path.join(dir, "account.json"), 0o600); } catch {} } catch {}
}
module.exports = dir;
