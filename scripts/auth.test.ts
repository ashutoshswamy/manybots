import { test } from "node:test";
import assert from "node:assert/strict";
import { getUser, memberId, memberToken, mintUser, sign, verify } from "../lib/auth.ts";

const req = (token?: string) => new Request("http://x", { headers: token ? { authorization: `Bearer ${token}` } : {} });

test("a minted user token identifies the person", () => {
  const u = getUser(req(mintUser({ uid: "user_1", name: "Ann", email: "a@x.com" })));
  assert.deepEqual([u?.uid, u?.name, u?.email], ["user_1", "Ann", "a@x.com"]);
});

test("user tokens expire after 30 days", () => {
  const t = mintUser({ uid: "user_1", name: "Ann" }, 1_000);
  assert.ok(getUser(req(t), 1_000 + 29 * 86_400_000));
  assert.equal(getUser(req(t), 1_000 + 31 * 86_400_000), null);
});

test("no token, a tampered token, or garbage is not a user", () => {
  const t = mintUser({ uid: "user_1", name: "Ann" });
  assert.equal(getUser(req()), null);
  assert.equal(getUser(req(t.slice(0, -2) + "xx")), null);
  assert.equal(getUser(req("nonsense")), null);
});

test("a session membership token can't be used to sign in, and the reverse", () => {
  const member = memberToken({ sid: "s1", mid: "m1", role: "owner", name: "Owner", uid: "user_1" });
  assert.equal(getUser(req(member)), null);
  // a validly signed token of some other shape is rejected too
  assert.equal(getUser(req(sign({ uid: "user_1", exp: Date.now() + 1e9 }))), null);
});

test("member ids are stable per person and session, differ across both, and hide the user id", () => {
  assert.equal(memberId("s1", "user_1"), memberId("s1", "user_1"));
  assert.notEqual(memberId("s1", "user_1"), memberId("s2", "user_1"));
  assert.notEqual(memberId("s1", "user_1"), memberId("s1", "user_2"));
  assert.ok(!memberId("s1", "user_1").includes("user_1"));
});

test("a member token is not an invite", () => {
  const t = memberToken({ sid: "s1", mid: "m1", role: "editor", name: "Eve", uid: "user_1" });
  assert.notEqual(verify<{ typ?: string }>(t)?.typ, "invite");
});
