// A small git panel: branch, status, commit and push, run with the system git in the working folder. Port of git.rs.
const { execFile } = require("child_process");

const git = (dir, args) => new Promise((res, rej) =>
  execFile("git", args, { cwd: dir, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }, timeout: 120000, maxBuffer: 16e6 }, (e, out, err) => {
    if (!e) return res(out.trim());
    rej(new Error(e.code === "ENOENT" ? "could not run git: not installed" : err.trim() || out.trim() || e.message));
  }));

function parse(porcelain) {
  const st = { branch: "", upstream: null, ahead: 0, behind: 0, files: [] };
  for (const l of porcelain.split("\n")) {
    if (l.startsWith("## ")) {
      const h = l.slice(3), m = h.match(/^(.*?)(?: \[(.*)\])?$/), names = m[1], tail = m[2] || "";
      const i = names.indexOf("...");
      const branch = i >= 0 ? names.slice(0, i) : names;
      st.upstream = i >= 0 ? names.slice(i + 3) : null;
      st.branch = branch.replace(/^No commits yet on /, "");
      for (const part of tail.split(", ")) {
        const a = part.match(/^ahead (\d+)/), b = part.match(/^behind (\d+)/);
        if (a) st.ahead = +a[1]; if (b) st.behind = +b[1];
      }
    } else if (l.length > 3) st.files.push([l.slice(0, 2).trim().replace(/ /g, ""), l.slice(3).trim().replace(/^"|"$/g, "")]);
  }
  return st;
}

const status = async (dir) => parse(await git(dir, ["status", "--porcelain=v1", "-b"]));

/** Stage everything and commit. Returns the fresh status. */
async function commit(dir, message) {
  if (!message.trim()) throw new Error("write a commit message first");
  await git(dir, ["add", "-A"]);
  await git(dir, ["commit", "-m", message.trim()]);
  return status(dir);
}

/** Push the current branch, setting its upstream on the first push. */
async function push(dir) {
  const st = await status(dir);
  await git(dir, st.upstream ? ["push"] : ["push", "-u", "origin", st.branch]);
  return status(dir);
}

module.exports = { parse, status, commit, push, git };
