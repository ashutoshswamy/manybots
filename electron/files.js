// File tree and text editor backend for the working folder. Paths from the window are checked to stay inside the root.
const fs = require("fs");
const path = require("path");

const SKIP = new Set([".git", "node_modules", "target", ".DS_Store"]);
const MAX_BYTES = 1_000_000;

/** Resolve `rel` under `root`, refusing anything that escapes it (including through symlinks). */
function inside(root, rel = "") {
  const full = path.resolve(root, rel), base = fs.realpathSync(root);
  const real = fs.existsSync(full) ? fs.realpathSync(full) : path.join(fs.realpathSync(path.dirname(full)), path.basename(full));
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error("that path is outside the working folder");
  return full;
}

/** Entries of one folder: folders first, then files, by name. */
function list(root, rel = "") {
  return fs.readdirSync(inside(root, rel), { withFileTypes: true }).filter((e) => !SKIP.has(e.name))
    .map((e) => ({ name: e.name, path: path.join(rel, e.name), dir: e.isDirectory() }))
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
}

function read(root, rel) {
  const full = inside(root, rel), st = fs.statSync(full);
  if (st.size > MAX_BYTES) throw new Error("that file is too big to edit here");
  const buf = fs.readFileSync(full);
  if (buf.includes(0)) throw new Error("that looks like a binary file");
  return buf.toString("utf8");
}

const write = (root, rel, text) => fs.writeFileSync(inside(root, rel), text);

module.exports = { list, read, write, inside };
