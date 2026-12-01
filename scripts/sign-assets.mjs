// Signs every release file with the maintainer's ed25519 key: node scripts/sign-assets.mjs <version> <dir>
// Writes <file>.sig = {version, sha256, sig}, where sig covers "<version>\n<sha256>" (the same scheme as sign-release.mjs).
// The app downloads the file and its .sig and installs only if the signature verifies against the public key built into it.
// MANYBOTS_SIGNING_KEY (PEM) comes from the repository secret; it must never be committed.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const [version, dir] = process.argv.slice(2);
const pem = process.env.MANYBOTS_SIGNING_KEY;
if (!version || !dir || !pem) { console.error("usage: MANYBOTS_SIGNING_KEY=<pem> node scripts/sign-assets.mjs <version> <dir>"); process.exit(1); }
const key = createPrivateKey(pem);
// A key that does not match the one the apps trust would ship updates nobody can install: stop before uploading.
const { PUBLIC_KEY, publicKeyObject } = createRequire(import.meta.url)("../electron/update-key.js");
const trusted = publicKeyObject(PUBLIC_KEY);
if (createPublicKey(key).export({ type: "spki", format: "der" }).compare(trusted.export({ type: "spki", format: "der" })) !== 0) {
  console.error("MANYBOTS_SIGNING_KEY does not match the public key in electron/update-key.js"); process.exit(1);
}
for (const f of readdirSync(dir).filter((n) => !/\.(sha256|sig)$/.test(n))) {
  const sha256 = createHash("sha256").update(readFileSync(join(dir, f))).digest("hex");
  const data = Buffer.from(`${version}\n${sha256}`);
  const sig = sign(null, data, key);
  if (!verify(null, data, trusted, sig)) throw new Error("self-check failed");
  writeFileSync(join(dir, `${f}.sig`), JSON.stringify({ version, sha256, sig: sig.toString("hex") }) + "\n");
  console.log("signed", f);
}
