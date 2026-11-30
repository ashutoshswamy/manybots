use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

/// A skill or command the agent can be told to run, shown in the `/` picker.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Cmd {
    pub name: String, // what gets typed, e.g. /caveman or /plugin:skill
    pub desc: String,
    pub source: String, // skill | command | built-in | plugin name
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ToolInfo {
    pub name: String,
    pub group: String, // Files | Shell | Web | Agents | Other | an MCP server name
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Plugin { pub name: String, pub version: String }

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Mcp { pub name: String, pub status: String }

/// Everything an agent can do on one machine. In host mode the owner publishes this to the room.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Catalog {
    pub commands: Vec<Cmd>,
    pub tools: Vec<ToolInfo>,
    pub plugins: Vec<Plugin>,
    pub mcp: Vec<Mcp>,
}

fn frontmatter(path: &Path) -> (Option<String>, String) {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    let mut name = None;
    let mut desc = String::new();
    if let Some(rest) = text.strip_prefix("---") {
        for l in rest.lines().skip(1) {
            if l.trim() == "---" { break; }
            if let Some(v) = l.strip_prefix("name:") { name = Some(v.trim().trim_matches('"').to_string()); }
            if let Some(v) = l.strip_prefix("description:") { desc = v.trim().trim_matches(|c| c == '"' || c == '>' || c == '|').trim().to_string(); }
        }
    }
    if desc.is_empty() {
        desc = text.lines().find(|l| !l.trim().is_empty() && !l.starts_with('#') && !l.starts_with("---")).unwrap_or("").to_string();
    }
    (name, desc.chars().take(110).collect())
}

fn subdirs(p: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(p).map(|d| d.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()).unwrap_or_default()
}

fn skills_in(dir: &Path, prefix: &str, source: &str, sigil: &str, out: &mut Vec<Cmd>) {
    for d in subdirs(dir) {
        let f = d.join("SKILL.md");
        if !f.is_file() { continue; }
        let (n, desc) = frontmatter(&f);
        let base = n.unwrap_or_else(|| d.file_name().unwrap().to_string_lossy().into());
        out.push(Cmd { name: format!("{sigil}{prefix}{base}"), desc, source: source.into() });
    }
}

fn commands_in(dir: &Path, prefix: &str, source: &str, out: &mut Vec<Cmd>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.extension().is_some_and(|x| x == "md") {
            let (_, desc) = frontmatter(&p);
            out.push(Cmd { name: format!("/{prefix}{}", p.file_stem().unwrap().to_string_lossy()), desc, source: source.into() });
        }
    }
}

/// Skills and commands read straight off disk. Gives descriptions, and a fallback when the agent can't be asked.
pub fn scan(agent: &str) -> Vec<Cmd> {
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
    let mut out = vec![];
    if agent == "claude" {
        let root = home.join(".claude");
        skills_in(&root.join("skills"), "", "skill", "/", &mut out);
        commands_in(&root.join("commands"), "", "command", &mut out);
        for market in subdirs(&root.join("plugins/cache")) {
            for plugin in subdirs(&market) {
                let pname = plugin.file_name().unwrap().to_string_lossy().to_string();
                let Some(ver) = subdirs(&plugin).into_iter().max() else { continue };
                skills_in(&ver.join("skills"), &format!("{pname}:"), &pname, "/", &mut out);
                commands_in(&ver.join("commands"), &format!("{pname}:"), &pname, &mut out);
            }
        }
    } else if agent == "antigravity" {
        for d in [".gemini/antigravity-cli/skills", ".gemini/skills", ".gemini/config/skills"] {
            skills_in(&home.join(d), "", "skill", "/", &mut out);
        }
    } else {
        skills_in(&home.join(".codex/skills"), "", "skill", "$", &mut out);
        commands_in(&home.join(".codex/prompts"), "prompts:", "prompt", &mut out);
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out.dedup_by(|a, b| a.name == b.name);
    out
}

fn tool_group(name: &str) -> String {
    if let Some(rest) = name.strip_prefix("mcp__") { return rest.split("__").next().unwrap_or("MCP").to_string(); }
    match name {
        "Read" | "Edit" | "Write" | "NotebookEdit" | "Glob" | "Grep" => "Files",
        "Bash" | "Monitor" | "KillShell" | "BashOutput" => "Shell",
        "WebSearch" | "WebFetch" => "Web",
        "Task" | "Agent" | "SendMessage" | "ListAgents" | "TaskStop" => "Agents",
        _ => "Other",
    }.to_string()
}

fn find_bin(bin: &str) -> Option<PathBuf> { crate::agent::find_bin(bin) }

/// Claude lists its real tools, commands, plugins and MCP servers in its startup event. Read it, then stop
/// the process before it contacts the model, so asking costs nothing.
async fn claude_init(cwd: &Path) -> Option<serde_json::Value> {
    let mut child = Command::new(find_bin("claude")?).args(["-p", "x", "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits"])
        .current_dir(cwd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true).spawn().ok()?;
    let mut lines = BufReader::new(child.stdout.take()?).lines();
    let found = tokio::time::timeout(std::time::Duration::from_secs(25), async {
        while let Ok(Some(l)) = lines.next_line().await {
            let Ok(m) = serde_json::from_str::<serde_json::Value>(&l) else { continue };
            if m["type"] == "system" && m["subtype"] == "init" { return Some(m); }
        }
        None
    }).await.ok().flatten();
    let _ = child.kill().await;
    found
}

fn strs(v: &serde_json::Value) -> Vec<String> { v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect() }

pub async fn discover(agent: &str, cwd: PathBuf) -> Catalog {
    let on_disk = tokio::task::spawn_blocking({ let a = agent.to_string(); move || scan(&a) }).await.unwrap_or_default();
    if agent == "claude" {
        let Some(init) = claude_init(&cwd).await else { return Catalog { commands: on_disk, ..Default::default() } };
        let skills = strs(&init["skills"]);
        let desc = |n: &str| on_disk.iter().find(|c| c.name.trim_start_matches('/') == n).map(|c| (c.desc.clone(), c.source.clone()));
        let mut commands: Vec<Cmd> = strs(&init["slash_commands"]).into_iter().map(|n| {
            let (d, src) = desc(&n).unwrap_or((String::new(), if skills.contains(&n) { "skill".into() } else { "built-in".into() }));
            Cmd { name: format!("/{n}"), desc: d, source: src }
        }).collect();
        commands.sort_by(|a, b| a.name.cmp(&b.name));
        commands.dedup_by(|a, b| a.name == b.name);
        let mut tools: Vec<ToolInfo> = strs(&init["tools"]).into_iter().map(|n| ToolInfo { group: tool_group(&n), name: n }).collect();
        tools.sort_by(|a, b| (a.group.as_str(), a.name.as_str()).cmp(&(b.group.as_str(), b.name.as_str())));
        let plugins = init["plugins"].as_array().into_iter().flatten().map(|p| Plugin {
            name: p["name"].as_str().unwrap_or("").into(), version: p["version"].as_str().unwrap_or("").into(),
        }).collect();
        let mcp = init["mcp_servers"].as_array().into_iter().flatten().map(|m| Mcp {
            name: m["name"].as_str().unwrap_or("").into(), status: m["status"].as_str().unwrap_or("").into(),
        }).collect();
        return Catalog { commands, tools, plugins, mcp };
    }
    // Antigravity does not list its tools up front, so show what is installed on disk.
    if agent == "antigravity" { return Catalog { commands: on_disk, ..Default::default() }; }
    // Codex has no startup listing: its own subcommands tell us what is installed.
    let Some(bin) = find_bin("codex") else { return Catalog { commands: on_disk, ..Default::default() } };
    let mcp_out = Command::new(&bin).args(["mcp", "list", "--json"]).stdin(Stdio::null()).output().await.ok();
    let mcp: Vec<Mcp> = mcp_out.and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok()).and_then(|v| v.as_array().cloned())
        .unwrap_or_default().into_iter().map(|m| Mcp { name: m["name"].as_str().unwrap_or("").into(), status: if m["enabled"] == true { "enabled" } else { "disabled" }.into() }).collect();
    let plug_out = Command::new(&bin).args(["plugin", "list"]).stdin(Stdio::null()).output().await.ok();
    let plugins: Vec<Plugin> = plug_out.map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default().lines()
        .filter(|l| l.contains("installed, enabled")).filter_map(|l| {
            let mut it = l.split_whitespace();
            let name = it.next()?.split('@').next()?.to_string();
            let version = l.split("installed, enabled").nth(1)?.split_whitespace().next().unwrap_or("").to_string();
            Some(Plugin { name, version })
        }).collect();
    let tools = ["Shell", "Apply patch", "Web search"].iter().map(|n| ToolInfo { name: (*n).into(), group: match *n { "Web search" => "Web", _ => "Files" }.into() })
        .chain(mcp.iter().filter(|m| m.status == "enabled").map(|m| ToolInfo { name: m.name.clone(), group: "MCP".into() })).collect();
    Catalog { commands: on_disk, tools, plugins, mcp }
}
