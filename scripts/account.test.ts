// Account features against the real schema in an in-memory Postgres: devices, invites, team, history, limits, export, delete.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { setExecutor } from "../lib/db.ts";
import { mintUser } from "../lib/auth.ts";
import * as track from "../lib/track.ts";
import { record } from "../lib/recording.ts";
import * as acct from "../lib/account.ts";
import { agentUsage, saveLimits } from "../lib/usage.ts";

before(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  setExecutor(async (text, params) => (await pg.query(text, params as unknown[])).rows as Record<string, unknown>[]);
  await track.upsertUser("ann", "ann@x.com", "Ann");
  await track.upsertUser("bob", "bob@x.com", "Bob");
  await track.sessionStarted("s1", "ann", "claude", "host", "Ann");
  await track.memberJoined("s1", "bob", "Bob", "editor");
});

const asReq = (token: string) => new Request("http://x", { headers: { authorization: `Bearer ${token}` } });

test("signing a device out kills its token, and only its token", async () => {
  const [a, b] = [await acct.addDevice("bob", "Laptop"), await acct.addDevice("bob", "Desktop")];
  const ta = mintUser({ uid: "bob", name: "Bob", did: a }), tb = mintUser({ uid: "bob", name: "Bob", did: b });
  assert.equal((await acct.liveUser(asReq(ta)))?.uid, "bob");
  assert.equal(await acct.revokeDevice("ann", a), false, "someone else's device is untouchable");
  assert.equal(await acct.revokeDevice("bob", a), true);
  assert.equal(await acct.liveUser(asReq(ta)), null);
  assert.equal((await acct.liveUser(asReq(tb)))?.uid, "bob");
  assert.equal(await acct.revokeAllDevices("bob"), 1);
  assert.equal(await acct.liveUser(asReq(tb)), null);
  assert.equal(await acct.liveUser(asReq(mintUser({ uid: "bob", name: "Bob" }))), null, "tokens from before devices existed are refused");
  assert.deepEqual((await acct.userDevices("bob")).map((d) => [d.label, d.revoked]).sort(), [["Desktop", true], ["Laptop", true]]); // same-millisecond rows have no fixed order
});

test("an owner can list and revoke an invite; strangers cannot", async () => {
  const id = await acct.createInvite("s1", "ann", "viewer", Date.now() + 60_000);
  assert.ok(id);
  assert.equal(await acct.createInvite("s1", "bob", "viewer", Date.now() + 60_000), undefined, "only the owner's invites are tracked");
  assert.equal(await acct.inviteUsable(id), true);
  assert.equal(await acct.inviteUsable(undefined), true, "old links without an id keep working");
  await acct.inviteUsed(id);
  const [s] = await acct.ownedSessions("ann");
  assert.deepEqual(s.invites.map((i) => [i.role, i.state, i.uses]), [["viewer", "active", 1]]);
  assert.equal(await acct.revokeInvite("bob", id!), false);
  assert.equal(await acct.revokeInvite("ann", id!), true);
  assert.equal(await acct.inviteUsable(id), false);
  assert.equal((await acct.ownedSessions("ann"))[0].invites[0].state, "revoked");
});

test("team changes are owner-only and leave the owner alone", async () => {
  assert.deepEqual((await acct.ownedSessions("ann"))[0].members.map((m) => [m.uid, m.role]), [["bob", "editor"]]);
  assert.equal(await acct.setMemberRole("bob", "s1", "ann", "viewer"), false);
  assert.equal(await acct.setMemberRole("ann", "s1", "ann", "viewer"), false, "the owner cannot demote themselves");
  assert.equal(await acct.setMemberRole("ann", "s1", "bob", "viewer"), true);
  assert.equal((await acct.ownedSessions("ann"))[0].members[0].role, "viewer");
  assert.equal(await acct.removeMember("bob", "s1", "ann"), false);
  assert.equal(await acct.removeMember("ann", "s1", "bob"), true);
  assert.deepEqual((await acct.ownedSessions("ann"))[0].members, []);
});

test("history shows the full chat to members only", async () => {
  await track.memberJoined("s1", "bob", "Bob", "editor");
  await record("s1", { type: "user", who: "Bob", text: "hello", ts: 1 });
  await record("s1", { type: "agent", text: "hi", ts: 2 });
  const [row] = await acct.sessionHistory("bob");
  assert.deepEqual([row.id, row.role, row.owner, row.prompts, row.events], ["s1", "editor", "Ann", 1, 2]);
  assert.deepEqual((await acct.sessionChat("bob", "s1"))!.events.map((e) => e.event.text), ["hello", "hi"]);
  assert.deepEqual((await acct.sessionChat("bob", "s1", 1))!.events.map((e) => e.seq), [2]);
  assert.equal(await acct.sessionChat("nobody", "s1"), null);
  assert.equal(await acct.sessionChat("bob", "missing"), null);
});

test("limits turn usage into warnings at 80% and 100%", async () => {
  await track.runStarted("s1", "bob", "claude", "host", 5);
  await track.usageReported("s1", { input: 700, cached: 0, output: 100 });
  await track.runEnded("s1", "done");
  assert.equal((await agentUsage("bob")).alerts.length, 0, "no limit, no alert");
  assert.equal(await saveLimits("bob", "claude", 1000, null), true);
  let u = await agentUsage("bob");
  assert.deepEqual(u.alerts.map((a) => [a.agent, a.period, a.level]), [["claude", "today", "near"]]);
  await saveLimits("bob", "claude", 800, 5000);
  u = await agentUsage("bob");
  assert.deepEqual(u.alerts.map((a) => [a.period, a.level]), [["today", "over"]]);
  assert.equal(u.agents.find((a) => a.agent === "claude")!.days.at(-1)!.tokens, 800);
  assert.equal(u.agents.find((a) => a.agent === "codex")!.days.length, 30);
  assert.equal(await saveLimits("bob", "gpt", 1, 1), false);
  await saveLimits("bob", "claude", null, null);
  assert.equal((await agentUsage("bob")).alerts.length, 0);
});

test("export holds your data; delete removes it and what you owned", async () => {
  const out = await acct.exportData("ann");
  assert.equal((out.user as { id: string }).id, "ann");
  assert.equal(out.ownedSessionChats.length, 2);
  assert.equal((await acct.exportData("bob")).ownedSessionChats.length, 0, "other people's chats are not in your export");

  await acct.deleteData("ann");
  assert.equal((await acct.exportData("ann")).user, null);
  assert.equal((await acct.sessionChat("bob", "s1")), null, "her session and its chat are gone");
  assert.equal((await acct.exportData("bob")).user !== null, true, "bob is untouched");
  await acct.deleteData("nobody"); // deleting nothing is not an error
});
