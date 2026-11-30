use crate::api::{Limit, Tool, Usage};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

#[derive(Clone, Debug, PartialEq)]
pub enum Status { Ready, NotLoggedIn, NotInstalled }

impl Status {
    pub fn label(&self) -> &'static str {
        match self { Status::Ready => "ready", Status::NotLoggedIn => "not logged in", Status::NotInstalled => "not installed" }
    }
}

// A GUI app doesn't inherit the shell PATH, so look in the usual install spots too.
/// The binary behind an agent name. Antigravity ships its CLI as `agy`.
fn bin_of(agent: &str) -> &str { if agent == "antigravity" { "agy" } else { agent } }

pub fn find_bin(agent: &str) -> Option<PathBuf> { find(agent) }

fn find(agent: &str) -> Option<PathBuf> {
    let bin = bin_of(agent);
    let home = std::env::var("HOME").unwrap_or_default();
    let mut dirs: Vec<PathBuf> = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).collect();
    dirs.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin"].map(PathBuf::from));
    dirs.push(PathBuf::from(&home).join(".local/bin"));
    dirs.push(PathBuf::from(&home).join(".npm-global/bin"));
    let names: Vec<String> = if cfg!(windows) { vec![format!("{bin}.exe"), format!("{bin}.cmd")] } else { vec![bin.to_string()] };
    dirs.into_iter().flat_map(|d| names.iter().map(move |n| d.join(n)).collect::<Vec<_>>()).find(|p| p.is_file())
}

pub async fn check(agent: &str) -> Status {
    let Some(bin) = find(agent) else { return Status::NotInstalled };
    if agent == "antigravity" {
        // agy has no status command. Its login is cached under ~/.gemini once `agy` has been run interactively.
        let home = std::env::var("HOME").unwrap_or_default();
        return if std::path::Path::new(&home).join(".gemini/antigravity-cli").exists() { Status::Ready } else { Status::NotLoggedIn };
    }
    let args: &[&str] = if agent == "claude" { &["auth", "status"] } else { &["login", "status"] };
    let Ok(out) = Command::new(bin).args(args).output().await else { return Status::NotLoggedIn };
    let text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    let ok = if agent == "claude" {
        serde_json::from_str::<Value>(&text).ok().and_then(|v| v["loggedIn"].as_bool()).unwrap_or(false)
    } else {
        out.status.success() && text.contains("Logged in")
    };
    if ok { Status::Ready } else { Status::NotLoggedIn }
}

/// How much of the machine the agent may touch. Chosen by the person whose machine runs it, never by guests.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Access { #[default] Files, Web, Everything }

impl Access {
    pub fn key(self) -> &'static str { match self { Access::Files => "files", Access::Web => "web", Access::Everything => "everything" } }
    pub fn parse(s: &str) -> Access { match s { "web" => Access::Web, "everything" => Access::Everything, _ => Access::Files } }
}

/// Which claude tools each level allows. `None` = all of them.
pub fn claude_allowed(a: Access) -> Option<&'static str> {
    match a { Access::Files => Some("Read Edit Write Glob Grep"), Access::Web => Some("Read Edit Write Glob Grep WebSearch WebFetch"), Access::Everything => None }
}

/// What the agent streams back: prose, or a tool call (re-sent with the same id when its result lands).
pub enum Out { Text(String), Tool(Tool), Usage(Usage) }

fn rel(path: &str, cwd: &std::path::Path) -> String {
    std::path::Path::new(path).strip_prefix(cwd).map(|p| p.display().to_string()).unwrap_or_else(|_| path.to_string())
}

fn lines_capped(prefix: &str, text: &str, max: usize) -> String {
    let all: Vec<&str> = text.lines().collect();
    let mut out: Vec<String> = all.iter().take(max).map(|l| format!("{prefix}{l}")).collect();
    if all.len() > max { out.push(format!("... {} more lines", all.len() - max)); }
    out.join("\n")
}

/// (summary, detail) for a claude tool call. Edits carry their diff so the card can show what changed.
fn claude_tool(name: &str, input: &Value, cwd: &std::path::Path) -> (String, String) {
    let s = |k: &str| input[k].as_str().unwrap_or("");
    match name {
        "Edit" => (rel(s("file_path"), cwd), format!("{}\n{}", lines_capped("- ", s("old_string"), 20), lines_capped("+ ", s("new_string"), 20))),
        "Write" => (rel(s("file_path"), cwd), lines_capped("+ ", s("content"), 30)),
        "Read" => (rel(s("file_path"), cwd), String::new()),
        "Glob" => (s("pattern").to_string(), String::new()),
        "Grep" => (s("pattern").to_string(), String::new()),
        _ => (input.as_object().and_then(|o| o.values().find_map(|v| v.as_str())).unwrap_or("").chars().take(80).collect(), String::new()),
    }
}

fn clean_cmd(c: &str) -> String {
    let c = c.trim();
    for p in ["/bin/zsh -lc ", "/bin/bash -lc ", "zsh -lc ", "bash -lc "] {
        if let Some(r) = c.strip_prefix(p) { return r.trim().trim_matches(|ch| ch == '\'' || ch == '"').to_string(); }
    }
    c.to_string()
}

pub fn workdir(sid: &str) -> std::io::Result<PathBuf> {
    let d = std::env::temp_dir().join("manybots").join(sid);
    std::fs::create_dir_all(&d)?;
    Ok(d)
}

/// Runs one prompt, sending text chunks on `out`. `aid` is the agent's own session id, kept for resuming.
/// `access` decides the box: files only (default), files plus web, or everything.
pub async fn run(agent: &str, cwd: PathBuf, prompt: &str, access: Access, aid: &mut Option<String>, out: async_channel::Sender<Out>) -> Result<(), String> {
    let bin = find(agent).ok_or_else(|| format!("{agent} not installed"))?;
    let plan = crate::models::plan(agent);
    // Standing instructions: Claude has a flag for them, the others get them in front of the prompt.
    let notes = crate::models::notes(agent);
    let with_notes;
    let prompt = if notes.is_empty() || agent == "claude" { prompt } else { with_notes = format!("{notes}\n\n{prompt}"); &with_notes };
    let mut args: Vec<String> = if agent == "claude" {
        let mut a: Vec<String> = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"].map(String::from).to_vec();
        if plan { a.extend(["--permission-mode".into(), "plan".into()]); } else { match claude_allowed(access) {
            Some(tools) => a.extend(["--permission-mode".into(), "acceptEdits".into(), "--allowedTools".into(), tools.into()]),
            None => a.extend(["--permission-mode".into(), "bypassPermissions".into()]),
        } }
        a
    } else if agent == "antigravity" {
        let mut a: Vec<String> = ["-p", prompt, "--output-format", "stream-json"].map(String::from).to_vec();
        if plan { a.extend(["--mode".into(), "plan".into()]); } else { match access {
            Access::Files => a.extend(["--mode".into(), "accept-edits".into()]),
            Access::Web => a.extend(["--mode".into(), "auto".into()]),
            Access::Everything => a.push("--dangerously-skip-permissions".into()),
        } }
        a
    } else {
        let mut a: Vec<String> = ["exec", "--json", "--skip-git-repo-check"].map(String::from).to_vec();
        if plan { a.extend(["-s".into(), "read-only".into()]); } else { match access {
            Access::Files => a.extend(["-s".into(), "workspace-write".into()]),
            Access::Web => a.extend(["-s".into(), "workspace-write".into(), "-c".into(), "sandbox_workspace_write.network_access=true".into()]),
            Access::Everything => a.push("--dangerously-bypass-approvals-and-sandbox".into()),
        } }
        a
    };
    for d in crate::models::dirs(agent) { args.extend(["--add-dir".to_string(), d]); }
    if agent == "claude" {
        let turns = crate::models::turns(agent);
        if turns > 0 { args.extend(["--max-turns".to_string(), turns.to_string()]); }
        if !notes.is_empty() { args.extend(["--append-system-prompt".to_string(), notes.clone()]); }
    }
    let model = crate::models::chosen(agent);
    if !model.is_empty() { args.extend([if agent == "codex" { "-m" } else { "--model" }.to_string(), model]); }
    let effort = crate::models::effort(agent);
    if !effort.is_empty() {
        if agent == "codex" { args.extend(["-c".to_string(), format!("model_reasoning_effort=\"{effort}\"")]); } else { args.extend(["--effort".to_string(), effort]); }
    }
    if let Some(id) = aid.clone() {
        if agent == "claude" { args.extend(["--resume".into(), id]); } else if agent == "antigravity" { args.extend(["--conversation".into(), id]); } else { args.extend(["resume".into(), id]); }
    }
    if agent == "codex" { args.push("-".into()); }

    let cwd = cwd.canonicalize().unwrap_or(cwd);
    let mut child = Command::new(bin).args(&args).current_dir(&cwd)
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true)
        .spawn().map_err(|e| e.to_string())?;
    let started = std::time::Instant::now();
    let mut stdin = child.stdin.take().unwrap();
    if agent != "antigravity" { stdin.write_all(prompt.as_bytes()).await.map_err(|e| e.to_string())?; } // agy takes the prompt as an argument
    drop(stdin);
    let mut stderr = child.stderr.take().unwrap();
    let err_task = tokio::spawn(async move {
        let mut s = String::new();
        let _ = tokio::io::AsyncReadExt::read_to_string(&mut stderr, &mut s).await;
        s
    });

    let work = async {
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let mut last_ctx: Option<u64> = None; // claude: what the newest request held, which is how full the context is
        let mut got_text = false; // antigravity: text already streamed, skip the final full response
        let mut streamed = false; // claude: partial deltas already sent, skip the final full message
        let mut tools: HashMap<String, Tool> = HashMap::new();
        let mut limits: Vec<Limit> = vec![]; // claude reports plan windows in a separate event
        while let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? {
            let Ok(m) = serde_json::from_str::<Value>(&line) else { continue };
            let mut emit: Vec<Out> = vec![];
            let mut fail: Option<String> = None;
            if agent == "claude" {
                if let Some(s) = m["session_id"].as_str() { *aid = Some(s.into()); }
                let ev = &m["event"];
                match (m["type"].as_str(), ev["type"].as_str()) {
                    (Some("stream_event"), Some("content_block_delta")) if ev["delta"]["type"] == "text_delta" => {
                        streamed = true;
                        emit.push(Out::Text(ev["delta"]["text"].as_str().unwrap_or("").into()));
                    }
                    (Some("assistant"), _) => {
                        let mu = &m["message"]["usage"];
                        if mu.is_object() {
                            let g = |k: &str| mu[k].as_u64().unwrap_or(0);
                            last_ctx = Some(g("input_tokens") + g("cache_read_input_tokens") + g("cache_creation_input_tokens") + g("output_tokens"));
                        }
                        for c in m["message"]["content"].as_array().into_iter().flatten() {
                            if c["type"] == "text" && !streamed { emit.push(Out::Text(c["text"].as_str().unwrap_or("").into())); }
                            if c["type"] == "tool_use" {
                                let name = c["name"].as_str().unwrap_or("tool");
                                let (summary, detail) = claude_tool(name, &c["input"], &cwd);
                                let t = Tool { id: c["id"].as_str().unwrap_or("").into(), name: name.into(), summary, status: "running".into(), detail };
                                tools.insert(t.id.clone(), t.clone());
                                emit.push(Out::Tool(t));
                            }
                        }
                        streamed = false;
                    }
                    (Some("user"), _) => {
                        for c in m["message"]["content"].as_array().into_iter().flatten() {
                            if c["type"] != "tool_result" { continue; }
                            let Some(t) = c["tool_use_id"].as_str().and_then(|id| tools.get_mut(id)) else { continue };
                            let failed = c["is_error"] == true;
                            t.status = if failed { "error" } else { "ok" }.into();
                            if failed { t.detail = c["content"].as_str().unwrap_or("").chars().take(400).collect(); }
                            emit.push(Out::Tool(t.clone()));
                        }
                    }
                    (Some("rate_limit_event"), _) => {
                        let w = &m["rate_limit_info"]["unifiedWindows"];
                        limits = [("five_hour", "5-hour"), ("seven_day", "7-day")].iter().filter_map(|(k, name)| {
                            let u = w[k]["utilization"].as_f64()?;
                            Some(Limit { name: (*name).into(), pct: u * 100.0, resets: w[k]["resetsAt"].as_u64().unwrap_or(0) })
                        }).collect();
                    }
                    (Some("result"), _) => {
                        let u = &m["usage"];
                        let n = |k: &str| u[k].as_u64().unwrap_or(0);
                        emit.push(Out::Usage(Usage {
                            input: n("input_tokens"), cached: n("cache_creation_input_tokens") + n("cache_read_input_tokens"), output: n("output_tokens"),
                            cost: m["total_cost_usd"].as_f64(), ms: m["duration_ms"].as_u64(),
                            model: m["modelUsage"].as_object().and_then(|o| o.keys().next().cloned()), limits: limits.clone(),
                            ctx: last_ctx, ctx_max: m["modelUsage"].as_object().and_then(|o| o.values().find_map(|v| v["contextWindow"].as_u64())),
                        }));
                        if m["is_error"] == true { fail = Some(m["result"].as_str().unwrap_or("claude failed").to_string()); }
                    }
                    _ => {}
                }
            } else if agent == "antigravity" {
                // {"event":"init|step_update|result", "<event>": {...}}
                match m["event"].as_str() {
                    Some("step_update") => {
                        let u = &m["step_update"];
                        if let Some(c) = u["conversation_id"].as_str() { *aid = Some(c.into()); }
                        match u["step_type"].as_str() {
                            Some("agent_response") => {
                                if let Some(t) = u["text_delta"].as_str() { got_text = true; emit.push(Out::Text(t.into())); }
                            }
                            Some("tool") => {
                                let info = &u["tool_info"];
                                let name = u["tool_name"].as_str().or(info["name"].as_str()).unwrap_or("tool");
                                let summary = info["parameters"].as_object().and_then(|o| o.values().find_map(|v| v.as_str())).map(|s| clean_cmd(&rel(s, &cwd))).unwrap_or_default();
                                let done = u["state"] == "DONE";
                                let failed = !info["error"].is_null();
                                let detail = if failed { info["error"]["message"].as_str().unwrap_or("").chars().take(400).collect() }
                                    else if done { info["output"].as_str().unwrap_or("").trim_end().lines().rev().take(25).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n") } else { String::new() };
                                let id = format!("agy-{}", u["step_index"]);
                                emit.push(Out::Tool(Tool { id, name: name.into(), summary, status: if !done { "running" } else if failed { "error" } else { "ok" }.into(), detail }));
                            }
                            _ => {}
                        }
                    }
                    Some("result") => {
                        let r = &m["result"];
                        if let Some(c) = r["conversation_id"].as_str() { *aid = Some(c.into()); }
                        if !got_text { if let Some(t) = r["response"].as_str() { emit.push(Out::Text(t.into())); } }
                        let u = &r["usage"];
                        let n = |k: &str| u[k].as_u64().unwrap_or(0);
                        emit.push(Out::Usage(Usage {
                            input: n("input_tokens"), cached: n("cache_read_tokens"), output: n("output_tokens") + n("thinking_tokens"),
                            ms: r["duration_seconds"].as_f64().map(|s| (s * 1000.0) as u64), ctx: Some(n("input_tokens")).filter(|c| *c > 0), ..Default::default()
                        }));
                        if r["status"].as_str().is_some_and(|s| s != "SUCCESS") {
                            fail = Some(r["error"].as_str().unwrap_or("antigravity failed").to_string());
                        }
                    }
                    _ => {}
                }
            } else {
                let item = &m["item"];
                let id = item["id"].as_str().unwrap_or("").to_string();
                match (m["type"].as_str(), item["type"].as_str()) {
                    (Some("thread.started"), _) => *aid = m["thread_id"].as_str().map(String::from),
                    (Some("item.started"), Some("command_execution")) => {
                        emit.push(Out::Tool(Tool { id, name: "Shell".into(), summary: clean_cmd(item["command"].as_str().unwrap_or("")), status: "running".into(), detail: String::new() }));
                    }
                    (Some("item.completed"), Some("command_execution")) => {
                        let ok = item["exit_code"].as_i64() == Some(0);
                        let out_text = item["aggregated_output"].as_str().unwrap_or("").trim_end();
                        let tail: Vec<&str> = out_text.lines().rev().take(25).collect::<Vec<_>>().into_iter().rev().collect();
                        emit.push(Out::Tool(Tool { id, name: "Shell".into(), summary: clean_cmd(item["command"].as_str().unwrap_or("")), status: if ok { "ok" } else { "error" }.into(), detail: tail.join("\n") }));
                    }
                    (Some("item.completed"), Some("file_change")) => {
                        let list: Vec<String> = item["changes"].as_array().into_iter().flatten()
                            .map(|c| format!("{} {}", c["kind"].as_str().unwrap_or("update"), rel(c["path"].as_str().unwrap_or(""), &cwd))).collect();
                        emit.push(Out::Tool(Tool { id, name: "Edit".into(), summary: format!("{} file(s)", list.len()), status: "ok".into(), detail: list.join("\n") }));
                    }
                    (Some("item.started"), Some("web_search")) | (Some("item.completed"), Some("web_search")) => {
                        emit.push(Out::Tool(Tool { id, name: "Search".into(), summary: item["query"].as_str().unwrap_or("").into(), status: if m["type"] == "item.completed" { "ok" } else { "running" }.into(), detail: String::new() }));
                    }
                    (Some("item.started"), Some("mcp_tool_call")) | (Some("item.completed"), Some("mcp_tool_call")) => {
                        let nm = format!("{}.{}", item["server"].as_str().unwrap_or(""), item["tool"].as_str().unwrap_or(""));
                        emit.push(Out::Tool(Tool { id, name: nm, summary: String::new(), status: if m["type"] == "item.completed" { "ok" } else { "running" }.into(), detail: String::new() }));
                    }
                    (Some("item.completed"), Some("agent_message")) => emit.push(Out::Text(format!("{}\n", item["text"].as_str().unwrap_or("")))),
                    (Some("turn.completed"), _) => {
                        let u = &m["usage"];
                        let (i, c) = (u["input_tokens"].as_u64().unwrap_or(0), u["cached_input_tokens"].as_u64().unwrap_or(0));
                        // codex counts cached tokens inside input_tokens; split them so both agents read the same
                        emit.push(Out::Usage(Usage { input: i.saturating_sub(c), cached: c, output: u["output_tokens"].as_u64().unwrap_or(0), ms: Some(started.elapsed().as_millis() as u64), ctx: Some(i).filter(|c| *c > 0), ctx_max: crate::models::codex_window(), ..Default::default() }));
                    }
                    (Some("turn.failed"), _) | (Some("error"), _) => {
                        return Err(m["error"]["message"].as_str().or(m["message"].as_str()).unwrap_or("codex failed").to_string());
                    }
                    _ => {}
                }
            }
            for o in emit {
                if matches!(&o, Out::Text(t) if t.is_empty()) { continue; }
                if out.send(o).await.is_err() { return Ok(()); }
            }
            if let Some(e) = fail { return Err(e); }
        }
        Ok::<(), String>(())
    };
    let res = tokio::time::timeout(std::time::Duration::from_secs(crate::models::timeout_min() * 60), work).await.map_err(|_| "agent timed out".to_string())?;
    res?;
    let status = child.wait().await.map_err(|e| e.to_string())?;
    if !status.success() {
        let e = err_task.await.unwrap_or_default();
        return Err(format!("{agent} exited {status}: {}", e.chars().rev().take(400).collect::<String>().chars().rev().collect::<String>().trim()));
    }
    Ok(())
}
