// Self-update without paid code signing. A release file is installed only after its sha256 matches and its ed25519 signature
// (<file>.sig, made in CI by scripts/sign-assets.mjs) verifies against the key in update-key.js. Files fetched by the app carry no
// download quarantine, so Gatekeeper and SmartScreen do not stop an update the way they stop a first manual install.
const { app } = require("electron");
const { createHash, verify } = require("crypto");
const { spawn, execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { PUBLIC_KEY, publicKeyObject } = require("./update-key");

const MAX_BYTES = 600 * 1024 * 1024;

/** The release file for this machine, or null when no build exists for it (for example Intel Macs). */
function assetName() {
  const a = process.arch;
  if (process.platform === "darwin") return { arm64: "manybots-macos-arm64.zip", x64: "manybots-macos-x64.zip" }[a] || null;
  if (process.platform === "win32") return a === "x64" ? "manybots-windows-x86_64-setup.exe" : null;
  if (process.platform === "linux") { // an AppImage replaces itself without root; a deb needs pkexec
    const arch = { x64: "x86_64", arm64: "aarch64" }[a]; return arch ? `manybots-linux-${arch}.${process.env.APPIMAGE ? "AppImage" : "deb"}` : null;
  }
  return null;
}

/** Does `sig` sign "<version>\n<sha256>" under the release key? */
function signedBy(version, sha256, sigHex, keyHex = PUBLIC_KEY) {
  try { return verify(null, Buffer.from(`${version}\n${sha256}`), publicKeyObject(keyHex), Buffer.from(sigHex, "hex")); } catch { return false; }
}

async function get(url, opts = {}) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15 * 60000), ...opts });
  if (!r.ok) throw new Error(`download failed (${r.status})`);
  return r;
}

/** Downloads and verifies this machine's file from release `info` ({version, assets:[{name, url}]}). -> { file, version }. */
async function stage(info, onProgress = () => {}) {
  const name = assetName(); if (!name) throw new Error("no automatic update for this computer");
  const file = info.assets.find((x) => x.name === name), sig = info.assets.find((x) => x.name === `${name}.sig`);
  if (!file || !sig) throw new Error("this release is not signed for this computer");
  const meta = await (await get(sig.url)).json();
  if (meta.version !== info.version) throw new Error("signature is for a different version");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manybots-update-")), dest = path.join(dir, name);
  const r = await get(file.url), total = +r.headers.get("content-length") || 0, hash = createHash("sha256");
  let got = 0;
  const body = Readable.fromWeb(r.body);
  body.on("data", (c) => { hash.update(c); got += c.length; if (got > MAX_BYTES) body.destroy(new Error("download too large")); if (total) onProgress(Math.floor((got / total) * 100)); });
  await pipeline(body, fs.createWriteStream(dest));
  const sha = hash.digest("hex");
  if (sha !== meta.sha256 || !signedBy(info.version, sha, meta.sig)) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error("the update did not verify, so it was not installed"); }
  return { file: dest, version: info.version };
}

const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, (e) => (e ? rej(e) : res())));

/** Installs a staged update and restarts. Throws when this install cannot update itself (the caller falls back to the release page). */
async function apply({ file }) {
  if (!app.isPackaged) throw new Error("not a packaged app");
  if (process.platform === "darwin") {
    const bundle = path.resolve(app.getPath("exe"), "../../..");
    if (!bundle.endsWith(".app")) throw new Error("not an app bundle");
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
    const dir = path.dirname(file);
    await run("ditto", ["-xk", file, dir]);
    const next = path.join(dir, "manybots.app");
    if (!fs.existsSync(path.join(next, "Contents", "MacOS"))) throw new Error("the update is not an app");
    // After this process exits: put the new app in place, keep the old one until the new one is there, then open it.
    const script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.3; done; mv "$2" "$2.old" && mv "$3" "$2" && open "$2" && rm -rf "$2.old" || { rm -rf "$2"; mv "$2.old" "$2"; open "$2"; }';
    spawn("sh", ["-c", script, "sh", String(process.pid), bundle, next], { detached: true, stdio: "ignore" }).unref();
    app.quit();
  } else if (process.platform === "win32") {
    spawn(file, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
    app.quit();
  } else if (process.env.APPIMAGE) {
    // Written next to the old file and renamed over it, so a failure never leaves a half-written app.
    const target = process.env.APPIMAGE, tmp = `${target}.update`;
    fs.accessSync(path.dirname(target), fs.constants.W_OK);
    fs.copyFileSync(file, tmp); fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, target);
    spawn(target, process.argv.slice(1), { detached: true, stdio: "ignore" }).unref();
    app.exit(0);
  } else {
    await run("pkexec", ["dpkg", "-i", file]);
    app.relaunch(); app.exit(0);
  }
}

module.exports = { assetName, signedBy, stage, apply };
