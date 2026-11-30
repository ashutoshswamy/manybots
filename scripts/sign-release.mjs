// Adds an ed25519 signature to an update manifest: node scripts/sign-release.mjs <manifest.json>
// The app refuses any update whose signature does not verify against the public key compiled into desktop/src/updater.rs.
// The private key (PEM) comes from MANYBOTS_SIGNING_KEY and must never be committed.
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [path] = process.argv.slice(2);
const pem = process.env.MANYBOTS_SIGNING_KEY;
if (!path || !pem) { console.error("usage: MANYBOTS_SIGNING_KEY=<pem> node scripts/sign-release.mjs <manifest.json>"); process.exit(1); }
const m = JSON.parse(readFileSync(path, "utf8"));
m.sig = sign(null, Buffer.from(`${m.version}\n${m.sha256}`), createPrivateKey(pem)).toString("hex");
writeFileSync(path, JSON.stringify(m) + "\n");
