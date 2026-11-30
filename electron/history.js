// ~/.manybots/history.json and the theme file: same formats as the Rust app, so both read each other's data.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = path.join(os.homedir(), ".manybots");
const hfile = path.join(dir, "history.json");
const tfile = path.join(dir, "theme");

const load = () => { try { return JSON.parse(fs.readFileSync(hfile, "utf8")); } catch { return []; } };
const save = (all) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(hfile, JSON.stringify(all, null, 2)); };

function upsert(all, e) {
  const next = [e, ...all.filter((x) => x.joined.id !== e.joined.id)].slice(0, 30);
  save(next); return next;
}
function setTitle(all, sid, title) {
  const e = all.find((x) => x.joined.id === sid);
  if (e && !e.title) { e.title = title.slice(0, 60); save(all); }
  return all;
}
const remove = (all, sid) => { const next = all.filter((x) => x.joined.id !== sid); save(next); return next; };

function loadTheme() {
  try { const [family, mode] = fs.readFileSync(tfile, "utf8").split("\n"); return { family: family.trim(), mode: (mode || "system").trim() }; }
  catch { return { family: "manybots", mode: "system" }; }
}
function saveTheme({ family, mode }) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(tfile, `${family}\n${mode}`); }

/** Deletes local data but keeps the sign-in, like Rust's history::wipe. */
function wipe() {
  try {
    for (const f of fs.readdirSync(dir)) if (f !== "account.json" && f !== "avatar") fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  } catch {}
  fs.rmSync(path.join(os.tmpdir(), "manybots"), { recursive: true, force: true });
}

module.exports = { load, upsert, setTitle, remove, loadTheme, saveTheme, wipe };
