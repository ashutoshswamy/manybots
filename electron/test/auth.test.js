const test = require("node:test");
const assert = require("node:assert");
const auth = require("../auth");
const { buildArgs } = require("../agent");

const get = (port, target) => fetch(`http://127.0.0.1:${port}${target}`, { redirect: "manual" });

test("handoff ignores strangers and takes the real callback once", async () => {
  const h = await auth.listen();
  assert.equal(h.state.length, 36);
  const waiter = h.wait("https://relay.example/", 10000);
  assert.equal((await get(h.port, "/callback?code=EVIL")).status, 400);
  assert.equal((await get(h.port, "/callback?code=EVIL&state=wrong")).status, 400);
  assert.equal((await get(h.port, `/other?code=EVIL&state=${h.state}`)).status, 400);
  assert.equal((await get(h.port, `/callback?code=&state=${h.state}`)).status, 400);
  const ok = await get(h.port, `/callback?code=GOOD_code-1&state=${h.state}`);
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get("location"), "https://relay.example/auth/desktop?connected=GOOD_code-1");
  assert.equal(await waiter, "GOOD_code-1");
});

test("handoff gives up when nobody comes", async () => {
  const h = await auth.listen();
  assert.equal(await h.wait("https://relay.example", 200), null);
});

test("access levels map to agent flags", () => {
  assert.ok(buildArgs("claude", "p", "files", null).join(" ").includes("--allowedTools Read Edit Write Glob Grep"));
  assert.ok(buildArgs("claude", "p", "everything", null).includes("bypassPermissions"));
  assert.ok(buildArgs("codex", "p", "everything", "T1").join(" ").includes("--dangerously-bypass-approvals-and-sandbox resume T1"));
});

test("codes come from deep links or paste", () => {
  const { codeOf } = auth;
  assert.equal(codeOf("manybots://auth?code=AbC_123-x"), "AbC_123-x");
  assert.equal(codeOf("manybots://auth?state=1&code=AbC"), "AbC");
  assert.equal(codeOf("  AbC_123-x \n"), "AbC_123-x");
  assert.equal(codeOf("manybots://auth"), null);
  assert.equal(codeOf("manybots://join/xyz.abc"), null);
  assert.equal(codeOf("https://example.com/x"), null);
  assert.equal(codeOf(""), null);
});

test("manual mode runs only read tools and names what it allowed", () => {
  const a = buildArgs("claude", "p", "files", null, { plan: false, manual: true, allow: ["Edit", "Bash(npm test)"], dirs: [], turns: 0, notes: "", model: "", effort: "" });
  const i = a.indexOf("--allowedTools");
  assert.deepEqual(a.slice(i + 1, i + 6), ["Read", "Glob", "Grep", "Edit", "Bash(npm test)"]);
  assert.equal(a[a.indexOf("--permission-mode") + 1], "default");
  const auto = buildArgs("claude", "p", "files", null, { plan: false, manual: false, allow: [], dirs: [], turns: 0, notes: "", model: "", effort: "" });
  assert.equal(auto[auto.indexOf("--permission-mode") + 1], "acceptEdits");
});

test("windows .cmd launchers go through cmd.exe with quoted arguments", () => {
  const { launch } = require("../agent-bin");
  const real = process.platform;
  Object.defineProperty(process, "platform", { value: "win32" });
  try {
    const [file, args, opts] = launch("C:\\n\\codex.cmd", ["exec", "a b"]);
    assert.match(file, /cmd/i);
    assert.deepEqual(args.slice(0, 3), ["/d", "/s", "/c"]);
    assert.ok(args[3].includes('"a b"') && opts.windowsVerbatimArguments);
    assert.equal(launch("C:\\n\\claude.exe", ["x"])[0], "C:\\n\\claude.exe");
  } finally { Object.defineProperty(process, "platform", { value: real }); }
});

test("images go to codex as -i, and a todo list reads as a checklist", () => {
  const { imagePaths, todoDetail } = require("../agent");
  const p = "look\n\nAttached files:\n/a/shot.PNG\n/a/notes.txt\n/b/pic.jpg";
  assert.deepEqual(imagePaths(p), ["/a/shot.PNG", "/b/pic.jpg"]);
  assert.deepEqual(imagePaths("no attachments"), []);
  const a = buildArgs("codex", p, "files", null, { plan: false, perm: "edit", allow: [], dirs: [], turns: 0, notes: "", model: "", effort: "" });
  assert.deepEqual(a.slice(a.indexOf("-i"), a.indexOf("-i") + 4), ["-i", "/a/shot.PNG", "-i", "/b/pic.jpg"]);
  assert.equal(a.at(-1), "-");
  assert.equal(todoDetail([{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }, { content: "c", status: "pending" }]), "✓ a\n● b\n○ c");
});

test("claude gets live permission prompts, a spend cap, a fallback model and subagent text; codex gets its profile", () => {
  const base = { plan: false, perm: "manual", allow: [], dirs: [], turns: 0, notes: "", model: "opus", effort: "" };
  const live = buildArgs("claude", "p", "files", null, { ...base, live: true, cap: 1.25 }).join(" ");
  assert.ok(live.includes("--input-format stream-json --permission-prompt-tool stdio"));
  assert.ok(live.includes("--max-budget-usd 1.25") && live.includes("--fallback-model sonnet") && live.includes("--forward-subagent-text"));
  const plain = buildArgs("claude", "p", "files", null, { ...base, model: "haiku", fallback: false }).join(" ");
  assert.ok(!plain.includes("--input-format") && !plain.includes("--fallback-model") && !plain.includes("--max-budget-usd"));
  assert.ok(buildArgs("codex", "p", "files", null, { ...base, profile: "work" }).join(" ").includes("-p work"));
  const { fallbackOf } = require("../agent");
  assert.deepEqual([fallbackOf("claude-opus-5-5"), fallbackOf("sonnet"), fallbackOf("haiku"), fallbackOf("")], ["sonnet", "haiku", null, "sonnet"]);
});
