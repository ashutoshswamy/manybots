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
