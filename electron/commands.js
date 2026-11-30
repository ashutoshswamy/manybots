// What an agent can do on this machine: skills, slash commands, tools, plugins, MCP servers. Port of desktop/src/commands.rs.
// The owner publishes this to the room so guests see the same `/` picker.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFile } = require("child_process");
const { find, spawnBin, execBin } = require("./agent-bin");

const home = os.homedir();
const subdirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(p, e.name)); } catch { return []; } };

function frontmatter(file) {
  let text = ""; try { text = fs.readFileSync(file, "utf8"); } catch {}
  let name = null, desc = "";
  if (text.startsWith("---")) {
    for (const l of text.slice(3).split("\n").slice(1)) {
      if (l.trim() === "---") break;
      if (l.startsWith("name:")) name = l.slice(5).trim().replace(/^"|"$/g, "");
      if (l.startsWith("description:")) desc = l.slice(12).trim().replace(/^["'>|\s]+|["'>|\s]+$/g, "");
    }
  }
  if (!desc) desc = text.split("\n").find((l) => l.trim() && !l.startsWith("#") && !l.startsWith("---")) || "";
  return [name, desc.slice(0, 110)];
}
function skillsIn(dir, prefix, source, sigil, out) {
  for (const d of subdirs(dir)) {
    const f = path.join(d, "SKILL.md"); if (!fs.existsSync(f)) continue;
    const [n, desc] = frontmatter(f);
    out.push({ name: `${sigil}${prefix}${n || path.basename(d)}`, desc, source });
  }
}
function commandsIn(dir, prefix, source, out) {
  let ents = []; try { ents = fs.readdirSync(dir); } catch {}
  for (const f of ents) if (f.endsWith(".md")) out.push({ name: `/${prefix}${f.slice(0, -3)}`, desc: frontmatter(path.join(dir, f))[1], source });
}

/** Skills and commands read straight off disk. Gives descriptions, and a fallback when the agent can't be asked. */
function scan(agent) {
  const out = [];
  if (agent === "claude") {
    const root = path.join(home, ".claude");
    skillsIn(path.join(root, "skills"), "", "skill", "/", out);
    commandsIn(path.join(root, "commands"), "", "command", out);
    for (const market of subdirs(path.join(root, "plugins/cache"))) for (const plugin of subdirs(market)) {
      const p = path.basename(plugin), ver = subdirs(plugin).sort().pop(); if (!ver) continue;
      skillsIn(path.join(ver, "skills"), `${p}:`, p, "/", out);
      commandsIn(path.join(ver, "commands"), `${p}:`, p, out);
    }
  } else if (agent === "antigravity") {
    for (const d of [".gemini/antigravity-cli/skills", ".gemini/skills", ".gemini/config/skills"]) skillsIn(path.join(home, d), "", "skill", "/", out);
  } else {
    skillsIn(path.join(home, ".codex/skills"), "", "skill", "$", out);
    commandsIn(path.join(home, ".codex/prompts"), "prompts:", "prompt", out);
  }
  out.sort((a, b) => (a.name < b.name ? -1 : 1));
  return out.filter((c, i) => !i || c.name !== out[i - 1].name);
}

const toolGroup = (n) => {
  if (n.startsWith("mcp__")) return n.slice(5).split("__")[0] || "MCP";
  if (["Read", "Edit", "Write", "NotebookEdit", "Glob", "Grep"].includes(n)) return "Files";
  if (["Bash", "Monitor", "KillShell", "BashOutput"].includes(n)) return "Shell";
  if (["WebSearch", "WebFetch"].includes(n)) return "Web";
  if (["Task", "Agent", "SendMessage", "ListAgents", "TaskStop"].includes(n)) return "Agents";
  return "Other";
};

/** Claude lists its real tools, commands, plugins and MCP servers in its startup event. Read it, then stop the process
 *  before it contacts the model, so asking costs nothing. */
function claudeInit(cwd) {
  const bin = find("claude"); if (!bin) return Promise.resolve(null);
  return new Promise((res) => {
    const c = spawnBin(bin, ["-p", "x", "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits"], { cwd, stdio: ["ignore", "pipe", "ignore"] });
    let buf = "", done = false;
    const end = (v) => { if (!done) { done = true; clearTimeout(t); c.kill(); res(v); } };
    const t = setTimeout(() => end(null), 25000);
    c.stdout.on("data", (d) => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const m = JSON.parse(l); if (m.type === "system" && m.subtype === "init") return end(m); } catch {}
      }
    });
    c.on("error", () => end(null)); c.on("close", () => end(null));
  });
}
const run = (bin, args) => new Promise((res) => { try { execBin(bin, args, { timeout: 15000 }, (_e, o) => res(o || "")); } catch { res(""); } });

async function discover(agent, cwd) {
  const onDisk = scan(agent);
  if (agent === "claude") {
    const init = await claudeInit(cwd); if (!init) return { commands: onDisk, tools: [], plugins: [], mcp: [] };
    const skills = init.skills || [];
    const cmds = (init.slash_commands || []).map((n) => {
      const d = onDisk.find((c) => c.name.replace(/^\//, "") === n);
      return { name: `/${n}`, desc: d?.desc || "", source: d?.source || (skills.includes(n) ? "skill" : "built-in") };
    }).sort((a, b) => (a.name < b.name ? -1 : 1));
    const tools = (init.tools || []).map((n) => ({ name: n, group: toolGroup(n) })).sort((a, b) => (a.group + a.name < b.group + b.name ? -1 : 1));
    return { commands: cmds.filter((c, i) => !i || c.name !== cmds[i - 1].name), tools,
      plugins: (init.plugins || []).map((p) => ({ name: p.name || "", version: p.version || "" })), mcp: (init.mcp_servers || []).map((m) => ({ name: m.name || "", status: m.status || "" })) };
  }
  if (agent === "antigravity") return { commands: onDisk, tools: [], plugins: [], mcp: [] };
  const bin = find("codex"); if (!bin) return { commands: onDisk, tools: [], plugins: [], mcp: [] };
  let mcp = []; try { mcp = JSON.parse(await run(bin, ["mcp", "list", "--json"])).map((m) => ({ name: m.name || "", status: m.enabled ? "enabled" : "disabled" })); } catch {}
  const plugins = (await run(bin, ["plugin", "list"])).split("\n").filter((l) => l.includes("installed, enabled")).map((l) => ({ name: l.trim().split(/\s+/)[0].split("@")[0], version: (l.split("installed, enabled")[1] || "").trim().split(/\s+/)[0] || "" }));
  const tools = [["Shell", "Files"], ["Apply patch", "Files"], ["Web search", "Web"], ...mcp.filter((m) => m.status === "enabled").map((m) => [m.name, "MCP"])].map(([name, group]) => ({ name, group }));
  return { commands: onDisk, tools, plugins, mcp };
}

module.exports = { scan, discover, toolGroup };
