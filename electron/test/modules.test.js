const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const difftext = require("../difftext");
const undo = require("../undo");
const git = require("../git");
const files = require("../files");
const extras = require("../extras");
const providers = require("../providers");
const runner = require("../runner");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "mb-"));

test("diff shows only what changed with a little context", () => {
  const a = "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight", b = "one\ntwo\nthree\nFOUR\nfive\nsix\nseven\neight";
  assert.equal(difftext.unified(a, b), "  two\n  three\n- four\n+ FOUR\n  five\n  six");
  assert.equal(difftext.unified("a\nb", "a\nb"), "");
  assert.equal(difftext.unified("x", "x\ny"), "  x\n+ y");
  assert.equal(difftext.whole("p\nq", true), "+ p\n+ q");
});

test("rejecting restores modified, created and deleted files", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "a.txt"), "new"); fs.writeFileSync(path.join(dir, "b.txt"), "made");
  const before = new Map([["a.txt", "old"], ["c.txt", "gone"]]);
  const fc = (p, k) => ({ path: p, kind: k, diff: "" });
  undo.record("t", dir, [fc("a.txt", "modified"), fc("b.txt", "created"), fc("c.txt", "deleted")], before);
  assert.ok(undo.hasLast("t") && undo.can("t", "a.txt"));
  undo.reject("t", "a.txt");
  assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "old");
  assert.ok(!undo.can("t", "a.txt"));
  undo.accept("t", "c.txt");
  assert.deepEqual(undo.undoLast("t"), ["b.txt"]);
  assert.ok(!fs.existsSync(path.join(dir, "b.txt")) && !fs.existsSync(path.join(dir, "c.txt")) && !undo.hasLast("t"));
  assert.throws(() => undo.reject("t", "../x"));
});

test("git parses status and commits in a real repo", async () => {
  const s = git.parse("## main...origin/main [ahead 2, behind 1]\n M src/a.rs\n?? new.txt\nA  b.rs\n");
  assert.deepEqual([s.branch, s.upstream, s.ahead, s.behind], ["main", "origin/main", 2, 1]);
  assert.deepEqual(s.files, [["M", "src/a.rs"], ["??", "new.txt"], ["A", "b.rs"]]);
  assert.equal(git.parse("## dev\n").upstream, null);
  assert.equal(git.parse("## No commits yet on main\n").branch, "main");
  const dir = tmp();
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "t@t"], ["config", "user.name", "t"]]) execFileSync("git", a, { cwd: dir });
  fs.writeFileSync(path.join(dir, "f.txt"), "x");
  assert.equal((await git.status(dir)).files.length, 1);
  await assert.rejects(git.commit(dir, " "));
  const st = await git.commit(dir, "first");
  assert.ok(!st.files.length && st.branch === "main");
});

test("file panel refuses paths outside the folder", () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, "d")); fs.writeFileSync(path.join(dir, "d", "a.txt"), "hi"); fs.writeFileSync(path.join(dir, "z.txt"), "z");
  assert.deepEqual(files.list(dir).map((e) => e.name), ["d", "z.txt"]);
  assert.equal(files.read(dir, "d/a.txt"), "hi");
  assert.throws(() => files.read(dir, "../etc/passwd"));
  assert.throws(() => files.write(dir, "../x", "no"));
});

test("budget compares in its own unit", () => {
  const b = { percent: false, stop: true, limit: 2 };
  assert.ok(!extras.exceeded(b, 1.99, 99) && extras.exceeded(b, 2, null) && !extras.exceeded(b, null, 99));
  const p = { percent: true, stop: false, limit: 80 };
  assert.ok(extras.exceeded(p, null, 81) && !extras.exceeded(p, 500, 10) && !extras.exceeded({ percent: false, stop: false, limit: 0 }, 1e9, 100));
  assert.equal(extras.unit(p, 80.4), "80%");
  assert.equal(extras.fill("do {{clipboard}} in {{folder}}", "X", "/p"), "do X in /p");
});

test("usage logs count responses once and read codex growth and limits", async () => {
  assert.equal(providers.dayOf("1970-01-01T00:00:00Z"), 0);
  assert.equal(providers.dayOf("2026-11-17T19:34:42.153Z"), 20774);
  const dir = tmp(), ts = "2026-11-17T10:00:00Z";
  const c = path.join(dir, "c.jsonl");
  fs.writeFileSync(c, [1, 2].map((n) => JSON.stringify({ timestamp: ts, requestId: "r", message: { id: "m", usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 7, output_tokens: n } } })).join("\n"));
  assert.deepEqual((await providers.claudeFile(c)).days[20774], { req: 1, input: 15, cached: 7, output: 2 });
  const x = path.join(dir, "x.jsonl"), tc = (i, o, cached) => JSON.stringify({ timestamp: ts, payload: { type: "token_count", info: { total_token_usage: { input_tokens: i, cached_input_tokens: cached, output_tokens: o } }, rate_limits: { primary: { used_percent: 12, window_minutes: 300, resets_at: 99 } } } });
  fs.writeFileSync(x, [tc(100, 10, 40), tc(100, 10, 40), tc(150, 30, 60)].join("\n"));
  const e = await providers.codexFile(x);
  assert.deepEqual(e.days[20774], { req: 2, input: 90, cached: 60, output: 30 });
  assert.deepEqual(e.limits[1], [{ name: "5-hour", pct: 12, resets: 99 }]);
});

test("a run's text diffs come from snapshots", () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, "a.txt"), "x");
  const t = runner.snapshotText(dir);
  assert.equal(t.get("a.txt"), "x");
});

test("undo survives a restart", () => {
  const home = tmp(), dir = tmp();
  fs.writeFileSync(path.join(dir, "a.txt"), "new");
  const { execFileSync: run } = require("child_process");
  const script = (body) => run(process.execPath, ["-e", `const undo=require(${JSON.stringify(path.resolve(__dirname, "../undo.js"))});${body}`], { env: { ...process.env, HOME: home, USERPROFILE: home } }).toString();
  script(`undo.record("p", ${JSON.stringify(dir)}, [{path:"a.txt",kind:"modified"}], new Map([["a.txt","old"]]))`);
  assert.equal(script(`process.stdout.write(String(undo.hasLast("p")))`), "true");
  script(`undo.reject("p","a.txt")`);
  assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "old");
  assert.equal(script(`process.stdout.write(String(undo.hasLast("p")))`), "false");
});

test("run finds the command that starts a project, or a page to preview", () => {
  const runcmd = require("../runcmd");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mb-run-"));
  assert.equal(runcmd.detect(d), null);
  fs.writeFileSync(path.join(d, "index.html"), "<h1>hi</h1>");
  assert.deepEqual(runcmd.detect(d), { preview: "index.html", label: "index.html" });
  fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ scripts: { start: "node a.js", dev: "vite" } }));
  assert.equal(runcmd.detect(d).cmd, "npm install && npm run dev");
  fs.mkdirSync(path.join(d, "node_modules"));
  assert.equal(runcmd.detect(d).cmd, "npm run dev");
});

test("the app keeps its own data folder and copies the Rust app's once", () => {
  const home = tmp(), { execFileSync: run } = require("child_process");
  fs.mkdirSync(path.join(home, ".manybots")); fs.writeFileSync(path.join(home, ".manybots", "account.json"), "{}");
  const dir = () => run(process.execPath, ["-e", `process.stdout.write(require(${JSON.stringify(path.resolve(__dirname, "../datadir.js"))}))`], { env: { ...process.env, HOME: home, USERPROFILE: home } }).toString();
  assert.equal(dir(), path.join(home, ".manybots-app"));
  assert.ok(fs.existsSync(path.join(home, ".manybots-app", "account.json")));
  fs.rmSync(path.join(home, ".manybots-app", "account.json")); dir(); // a second start does not copy again
  assert.ok(!fs.existsSync(path.join(home, ".manybots-app", "account.json")));
  assert.ok(fs.existsSync(path.join(home, ".manybots", "account.json"))); // the Rust app's files are left alone
});
