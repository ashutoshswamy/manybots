// The desktop app's interface (electron/) is served by this site at /ui/, so a deploy updates every installed app.
// Copies the interface files into public/ui and stamps them with a content hash (version.json) the app polls for changes.
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const src = "electron", out = "public/ui";
const files = ["index.html", "style.css", "gate.js", "md.js", "morph.js", "renderer.js", "panels.js", "boot.js"];
const dirs = ["vendor", "assets"];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of files) cpSync(join(src, f), join(out, f));
for (const d of dirs) cpSync(join(src, d), join(out, d), { recursive: true });

const walk = (d) => readdirSync(d).sort().flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const hash = createHash("sha256");
for (const f of walk(out)) hash.update(f).update(readFileSync(f));
writeFileSync(join(out, "version.json"), JSON.stringify({ v: hash.digest("hex").slice(0, 12) }));
console.log("ui synced:", JSON.parse(readFileSync(join(out, "version.json"), "utf8")).v);
