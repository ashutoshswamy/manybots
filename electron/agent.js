// Runs claude / codex / antigravity as child processes and normalizes their JSON streams.
// Port of desktop/src/agent.rs.
const { spawn, execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");

const { find, check, spawnBin } = require("./agent-bin");
const models = require("./models");

// How much of the machine the agent may touch. Chosen by the machine's owner, never by guests.
const CLAUDE_TOOLS = { files: "Read Edit Write Glob Grep", web: "Read Edit Write Glob Grep WebSearch WebFetch" };

const rel = (p, cwd) => (p && p.startsWith(cwd + path.sep) ? p.slice(cwd.length + 1) : p || "");
const capped = (prefix, text = "", max) => {
  const all = text.split("\n");
  const out = all.slice(0, max).map((l) => prefix + l);
  if (all.length > max) out.push(`... ${all.length - max} more lines`);
  return out.join("\n");
};
const cleanCmd = (c = "") => {
  c = c.trim();
  for (const p of ["/bin/zsh -lc ", "/bin/bash -lc ", "zsh -lc ", "bash -lc "])
    if (c.startsWith(p)) return c.slice(p.length).trim().replace(/^['"]|['"]$/g, "");
  return c;
};
const tail = (s = "", n = 25) => s.trimEnd().split("\n").slice(-n).join("\n");
const firstString = (o) => Object.values(o || {}).find((v) => typeof v === "string") || "";

/** TodoWrite as a readable checklist: done, in progress, to do. */
const todoDetail = (todos = []) => todos.map((t) => `${t.status === "completed" ? "✓" : t.status === "in_progress" ? "●" : "○"} ${t.content || t.activeForm || ""}`).join("\n");
/** Pictures named in the "Attached files:" list at the end of a prompt, for agents that take images as an option instead of reading a path. */
const imagePaths = (prompt = "") => {
  const mark = "\n\nAttached files:\n", i = prompt.lastIndexOf(mark); if (i < 0) return [];
  return prompt.slice(i + mark.length).split("\n").map((l) => l.trim()).filter((l) => /\.(png|jpe?g|gif|webp)$/i.test(l));
};

function claudeTool(name, input, cwd) {
  const s = (k) => input?.[k] ?? "";
  switch (name) {
    case "TodoWrite": { const t = input?.todos || []; return [`${t.filter((x) => x.status === "completed").length} of ${t.length} done`, todoDetail(t)]; }
    case "Edit": return [rel(s("file_path"), cwd), `${capped("- ", s("old_string"), 20)}\n${capped("+ ", s("new_string"), 20)}`];
    case "Write": return [rel(s("file_path"), cwd), capped("+ ", s("content"), 30)];
    case "Read": return [rel(s("file_path"), cwd), ""];
    case "Glob": case "Grep": return [s("pattern"), ""];
    default: return [firstString(input).slice(0, 80), ""];
  }
}

// perm is the owner's choice per session: manual | edit | plan | auto. `access` stays the ceiling on what any mode can touch.
const PLAN_NOTE = "Plan only: explore, then present a plan. Do not change files or run commands that change anything.";
/** A smaller model to carry on with when the chosen one is busy or unavailable. */
const fallbackOf = (m = "") => (/haiku/i.test(m) ? null : /sonnet/i.test(m) ? "haiku" : "sonnet");
function buildArgs(agent, prompt, access, aid, cfg = models.settings(agent)) {
  const perm = cfg.manual ? "manual" : cfg.perm || "edit";
  let a;
  if (agent === "claude") {
    a = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--forward-subagent-text"];
    // The owner answers permission prompts as they come (see run): Claude asks over stdin and waits instead of refusing.
    if (cfg.live) a.push("--input-format", "stream-json", "--permission-prompt-tool", "stdio");
    const reads = ["Read", "Glob", "Grep", ...(access === "files" ? [] : ["WebSearch", "WebFetch"])];
    if (perm === "plan") a.push("--permission-mode", "plan");
    else if (perm === "manual") {
      // Read-only tools run, everything else is denied and reported so the owner can allow it.
      a.push("--permission-mode", "default", "--allowedTools", ...reads, ...cfg.allow);
    } else if (perm === "auto") {
      a.push("--permission-mode", "auto");
      if (access !== "everything") a.push("--disallowedTools", "Bash", ...(access === "files" ? ["WebSearch", "WebFetch"] : []));
    } else {
      a.push("--permission-mode", access === "everything" ? "bypassPermissions" : "acceptEdits");
      if (access !== "everything") a.push("--allowedTools", CLAUDE_TOOLS[access] || CLAUDE_TOOLS.files);
    }
  } else if (agent === "antigravity") {
    a = ["-p", prompt, "--output-format", "stream-json"];
    if (perm === "plan") a.push("--mode", "plan");
    else if (perm === "manual") a.push("--mode", "default");
    else if (access === "everything") a.push("--dangerously-skip-permissions");
    else a.push("--mode", perm === "auto" && access === "web" ? "auto" : "accept-edits");
  } else {
    a = ["exec", "--json", "--skip-git-repo-check"];
    if (perm === "plan" || perm === "manual") a.push("-s", "read-only");
    else if (access === "everything") a.push("--dangerously-bypass-approvals-and-sandbox");
    else if (access !== "files") a.push("-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true");
    else a.push("-s", "workspace-write");
  }
  for (const d of cfg.dirs) a.push("--add-dir", d);
  if (agent === "claude") {
    if (cfg.turns > 0) a.push("--max-turns", String(cfg.turns));
    if (cfg.cap > 0) a.push("--max-budget-usd", String(cfg.cap));
    const fb = cfg.fallback !== false && fallbackOf(cfg.model); if (fb) a.push("--fallback-model", fb);
    if (cfg.notes) a.push("--append-system-prompt", cfg.notes);
  }
  if (cfg.model) a.push(agent === "codex" ? "-m" : "--model", cfg.model);
  if (agent === "codex" && cfg.profile) a.push("-p", cfg.profile);
  if (cfg.effort) { if (agent === "codex") a.push("-c", `model_reasoning_effort="${cfg.effort}"`); else a.push("--effort", cfg.effort); }
  if (aid) {
    if (agent === "claude") a.push("--resume", aid); else if (agent === "antigravity") a.push("--conversation", aid); else a.push("resume", aid);
  }
  if (agent === "codex") { for (const img of imagePaths(prompt)) a.push("-i", img); a.push("-"); }
  return a;
}

/**
 * Runs one prompt. `emit({text}|{tool}|{usage})` streams output; `state.aid` is the agent's own session id for resuming.
 * Resolves on success, rejects with a message. `signal` aborts (the child is killed).
 */
async function run({ agent, cwd, prompt, access = "files", state, emit, signal, perm = "edit", allow = [], onAsk, cap = 0 }) {
  let timeoutMin;
  const bin = find(agent);
  if (!bin) throw new Error(`${agent} not installed`);
  cwd = fs.realpathSync(cwd);
  const cfg = { ...models.settings(agent), perm, allow, cap, live: agent === "claude" && !!onAsk && (perm === "manual" || perm === "auto") };
  // Standing instructions: Claude has a flag for them, the others get them in front of the prompt.
  if (cfg.notes && agent !== "claude") prompt = `${cfg.notes}\n\n${prompt}`;
  if (perm === "plan" && agent === "codex") prompt = `${PLAN_NOTE}\n\n${prompt}`;
  timeoutMin = models.timeoutMin();
  const child = spawnBin(bin, buildArgs(agent, prompt, access, state.aid, cfg), { cwd, stdio: ["pipe", "pipe", "pipe"], signal });
  const started = Date.now();
  let stderr = "";
  child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
  if (cfg.live) child.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: prompt } }) + "\n"); // stays open for permission answers
  else { if (agent !== "antigravity") child.stdin.write(prompt); /* agy takes the prompt as an argument */ child.stdin.end(); }
  const reply = (response) => { try { child.stdin.writable && child.stdin.write(JSON.stringify({ type: "control_response", response }) + "\n"); } catch {} };

  const tools = new Map();
  let thoughts = 0, lastCtx = null, got = false, streamed = false, limits = [], failure = null;
  const timer = setTimeout(() => { failure = "agent timed out"; child.kill(); }, timeoutMin * 60000);
  const exited = new Promise((res, rej) => { child.on("error", rej); child.on("close", (code) => res(code)); });

  const handle = (m) => {
    if (agent === "claude") return claudeEvent(m);
    if (agent === "antigravity") return agyEvent(m);
    return codexEvent(m);
  };

  function claudeEvent(m) {
    if (m.session_id) state.aid = m.session_id;
    const ev = m.event || {}, sub = m.parent_tool_use_id;
    if (m.type === "control_request") {
      const r = m.request || {};
      if (r.subtype !== "can_use_tool") return reply({ subtype: "error", request_id: m.request_id, error: "unsupported request" });
      Promise.resolve(onAsk({ id: m.request_id, tool: r.tool_name, input: r.input || {}, desc: r.description || "" })).catch(() => ({ allow: false }))
        .then((d) => reply({ subtype: "success", request_id: m.request_id, response: d?.allow ? { behavior: "allow", updatedInput: r.input || {} } : { behavior: "deny", message: d?.message || "The owner did not allow this." } }));
    } else if (m.type === "stream_event" && ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
      if (!sub) { streamed = true; emit({ text: ev.delta.text || "" }); }
    } else if (m.type === "assistant") {
      const mu = m.message?.usage;
      if (mu) lastCtx = (mu.input_tokens || 0) + (mu.cache_read_input_tokens || 0) + (mu.cache_creation_input_tokens || 0) + (mu.output_tokens || 0);
      for (const c of m.message?.content || []) {
        // A subagent's words are its own row, not part of the main reply.
        if (sub && (c.type === "text" || c.type === "thinking") && (c.text || c.thinking)) {
          const t = c.text || c.thinking; emit({ tool: { id: `sub-${sub}-${++thoughts}`, name: "Subagent", summary: t.split("\n")[0].slice(0, 80), status: "ok", detail: t.slice(0, 4000) } }); continue;
        }
        if (c.type === "text" && !streamed) emit({ text: c.text || "" });
        if (c.type === "thinking" && c.thinking) emit({ tool: { id: `think-${++thoughts}`, name: "Thinking", summary: c.thinking.split("\n")[0].slice(0, 80), status: "ok", detail: c.thinking.slice(0, 4000) } });
        if (c.type === "tool_use") {
          const [summary, detail] = claudeTool(c.name, c.input, cwd);
          const t = { id: c.id || "", name: c.name || "tool", summary, status: "running", detail };
          tools.set(t.id, t); emit({ tool: { ...t } });
        }
      }
      streamed = false;
    } else if (m.type === "user") {
      for (const c of m.message?.content || []) {
        const t = c.type === "tool_result" && tools.get(c.tool_use_id);
        if (!t) continue;
        t.status = c.is_error ? "error" : "ok";
        if (c.is_error) t.detail = String(c.content ?? "").slice(0, 400);
        emit({ tool: { ...t } });
      }
    } else if (m.type === "rate_limit_event") {
      const w = m.rate_limit_info?.unifiedWindows || {};
      limits = [["five_hour", "5-hour"], ["seven_day", "7-day"]].filter(([k]) => typeof w[k]?.utilization === "number")
        .map(([k, name]) => ({ name, pct: w[k].utilization * 100, resets: w[k].resetsAt || 0 }));
    } else if (m.type === "result") {
      if (cfg.live) child.stdin.end();
      const u = m.usage || {}, mu = m.modelUsage || {}, n = (k) => u[k] || 0;
      emit({ usage: {
        input: n("input_tokens"), cached: n("cache_creation_input_tokens") + n("cache_read_input_tokens"), output: n("output_tokens"),
        cost: m.total_cost_usd ?? null, ms: m.duration_ms ?? null, model: Object.keys(mu)[0] ?? null, limits,
        ctx: lastCtx, ctx_max: Object.values(mu).find((v) => v.contextWindow)?.contextWindow ?? null,
      } });
      if (Array.isArray(m.permission_denials) && m.permission_denials.length)
        emit({ denials: m.permission_denials.map((d) => ({ tool: d.tool_name, input: d.tool_input || {} })) });
      if (m.is_error) failure = m.result || "claude failed";
    }
  }

  function agyEvent(m) {
    if (m.event === "step_update") {
      const u = m.step_update || {};
      if (u.conversation_id) state.aid = u.conversation_id;
      if (u.step_type === "agent_response" && u.text_delta) { got = true; emit({ text: u.text_delta }); }
      else if (u.step_type === "tool") {
        const info = u.tool_info || {}, done = u.state === "DONE", failed = info.error != null;
        const detail = failed ? String(info.error.message ?? "").slice(0, 400) : done ? tail(info.output) : "";
        emit({ tool: { id: `agy-${u.step_index}`, name: u.tool_name || info.name || "tool",
          summary: cleanCmd(rel(firstString(info.parameters), cwd)), status: !done ? "running" : failed ? "error" : "ok", detail } });
      }
    } else if (m.event === "result") {
      const r = m.result || {}, u = r.usage || {}, n = (k) => u[k] || 0;
      if (r.conversation_id) state.aid = r.conversation_id;
      if (!got && r.response) emit({ text: r.response });
      emit({ usage: { input: n("input_tokens"), cached: n("cache_read_tokens"), output: n("output_tokens") + n("thinking_tokens"),
        ms: r.duration_seconds != null ? Math.round(r.duration_seconds * 1000) : null, ctx: n("input_tokens") || null, limits: [] } });
      if (r.status && r.status !== "SUCCESS") failure = r.error || "antigravity failed";
    }
  }

  function codexEvent(m) {
    const item = m.item || {}, id = item.id || "", ty = item.type;
    const running = m.type === "item.started";
    if (m.type === "thread.started") state.aid = m.thread_id;
    else if (ty === "command_execution" && (running || m.type === "item.completed"))
      emit({ tool: { id, name: "Shell", summary: cleanCmd(item.command), status: running ? "running" : item.exit_code === 0 ? "ok" : "error",
        detail: running ? "" : tail(item.aggregated_output) } });
    else if (m.type === "item.completed" && ty === "file_change") {
      const list = (item.changes || []).map((c) => `${c.kind || "update"} ${rel(c.path, cwd)}`);
      emit({ tool: { id, name: "Edit", summary: `${list.length} file(s)`, status: "ok", detail: list.join("\n") } });
    } else if (ty === "web_search" && (running || m.type === "item.completed"))
      emit({ tool: { id, name: "Search", summary: item.query || "", status: running ? "running" : "ok", detail: "" } });
    else if (ty === "mcp_tool_call" && (running || m.type === "item.completed"))
      emit({ tool: { id, name: `${item.server || ""}.${item.tool || ""}`, summary: "", status: running ? "running" : "ok", detail: "" } });
    else if (m.type === "item.completed" && ty === "reasoning" && item.text)
      emit({ tool: { id: id || `think-${++thoughts}`, name: "Thinking", summary: item.text.split("\n")[0].slice(0, 80), status: "ok", detail: item.text.slice(0, 4000) } });
    else if (m.type === "item.completed" && ty === "agent_message") emit({ text: `${item.text || ""}\n` });
    else if (m.type === "turn.completed") {
      const u = m.usage || {}, i = u.input_tokens || 0, c = u.cached_input_tokens || 0;
      // codex counts cached tokens inside input_tokens; split them so every agent reads the same
      emit({ usage: { input: Math.max(i - c, 0), cached: c, output: u.output_tokens || 0, ms: Date.now() - started, ctx: i || null, ctx_max: models.codexWindow(), limits: [] } });
    } else if (m.type === "turn.failed" || m.type === "error") failure = m.error?.message || m.message || "codex failed";
  }

  for await (const line of readline.createInterface({ input: child.stdout })) {
    let m; try { m = JSON.parse(line); } catch { continue; }
    handle(m);
    if (failure) { child.kill(); break; }
  }
  clearTimeout(timer);
  let code;
  try { code = await exited; } catch (e) { if (e.name === "AbortError") return; throw e; }
  if (failure) throw new Error(failure);
  if (code !== 0 && !signal?.aborted) throw new Error(`${agent} exited ${code}: ${stderr.trim().slice(-400)}`);
}

module.exports = { find, check, run, buildArgs, todoDetail, imagePaths, fallbackOf };
