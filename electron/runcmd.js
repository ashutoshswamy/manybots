// What "Run" does for a working folder: the command that starts the project, or a page to preview. Null when nothing is recognisable.
const fs = require("fs");
const path = require("path");

const has = (root, f) => fs.existsSync(path.join(root, f));

function detect(root) {
  if (has(root, "package.json")) {
    let scripts = {}; try { scripts = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts || {}; } catch {}
    const script = ["dev", "start", "serve"].find((s) => scripts[s]);
    if (script) return { cmd: `${has(root, "node_modules") ? "" : "npm install && "}npm run ${script}`, label: `npm run ${script}` };
  }
  if (has(root, "manage.py")) return { cmd: "python3 manage.py runserver", label: "Django server" };
  for (const f of ["app.py", "main.py"]) if (has(root, f)) return { cmd: `python3 ${f}`, label: `python3 ${f}` };
  if (has(root, "Cargo.toml")) return { cmd: "cargo run", label: "cargo run" };
  if (has(root, "go.mod")) return { cmd: "go run .", label: "go run ." };
  if (has(root, "index.html")) return { preview: "index.html", label: "index.html" };
  return null;
}

module.exports = { detect };
