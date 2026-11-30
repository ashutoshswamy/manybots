// Runs the real schema and the real queries against an in-memory Postgres (PGlite).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { setExecutor } from "../lib/db.ts";
import * as track from "../lib/track.ts";
import { record, replay } from "../lib/recording.ts";
import { userStats } from "../lib/stats.ts";

before(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  setExecutor(async (text, params) => (await pg.query(text, params as unknown[])).rows as Record<string, unknown>[]);
});

test("a user's usage adds up across sessions, attributed to whoever prompted", async () => {
  await track.upsertUser("u_ann", "ann@example.com", "Ann");
  await track.upsertUser("u_bob", "bob@example.com", "Bob");
  await track.sessionStarted("s1", "u_ann", "claude", "host", "Ann");
  await track.memberJoined("s1", "u_bob", "Bob", "editor");
  await track.sessionStarted("s2", "u_bob", "codex", "local", "Bob");

  // Bob prompts Ann's host session: Claude edits two files, then a shell call fails
  await track.runStarted("s1", "u_bob", "claude", "host", 120);
  await track.toolFinished("s1", "Edit");
  await track.toolFinished("s1", "Edit");
  await track.toolFinished("s1", "Shell");
  await track.filesChanged("s1", 2);
  await track.usageReported("s1", { input: 100, cached: 900, output: 50, cost: 0.25, ms: 4000, model: "claude-sonnet-5-5" });
  await track.runEnded("s1", "done");

  // Bob again, this one fails
  await track.runStarted("s1", "u_bob", "claude", "host", 80);
  await track.usageReported("s1", { input: 10, cached: 0, output: 5, cost: 0.05, ms: 1000 });
  await track.runEnded("s1", "error");

  // Ann prompts once (codex has no cost)
  await track.runStarted("s2", "u_bob", "codex", "local", 40);
  await track.usageReported("s2", { input: 7, cached: 3, output: 2, ms: 500 });
  await track.runEnded("s2", "done");
  await track.runStarted("s1", "u_ann", "claude", "host", 10);
  await track.runEnded("s1", "done");

  const bob = await userStats("u_bob");
  assert.equal(bob.runs, 3);
  assert.deepEqual([bob.done, bob.errors], [2, 1]);
  assert.deepEqual([bob.input, bob.cached, bob.output], [117, 903, 57]);
  assert.ok(Math.abs(bob.cost - 0.3) < 1e-9);
  assert.equal(bob.ms, 5500);
  assert.equal(bob.files, 2);
  assert.deepEqual([bob.owned, bob.joined, bob.people], [1, 1, 1]);
  assert.deepEqual(bob.tools, [{ label: "Edit", count: 2 }, { label: "Shell", count: 1 }]);
  assert.deepEqual(bob.agents.map((a) => [a.label, a.runs]), [["claude", 2], ["codex", 1]]);
  assert.deepEqual(bob.modes.map((a) => [a.label, a.runs]), [["host", 2], ["local", 1]]);
  assert.equal(bob.daily.length, 30);
  assert.equal(bob.daily.at(-1)!.runs, 3, "today holds all three runs");
  assert.equal(bob.recent.length, 2);
  assert.equal(bob.recent.find((r) => r.id === "s1")!.prompts, 2);

  // Ann sees only her own: one run, and none of Bob's tokens
  const ann = await userStats("u_ann");
  assert.equal(ann.runs, 1);
  assert.equal(ann.input + ann.output, 0);
  assert.equal(ann.tools.length, 0);
});

test("a stranger has empty stats, not an error", async () => {
  const s = await userStats("nobody");
  assert.equal(s.runs, 0);
  assert.equal(s.daily.length, 30);
  assert.deepEqual(s.recent, []);
});

test("a crashed run left open does not hide the next one", async () => {
  await track.upsertUser("u_cy", "cy@example.com", "Cy");
  await track.sessionStarted("s3", "u_cy", "claude", "host", "Cy");
  await track.runStarted("s3", "u_cy", "claude", "host", 5); // never finishes
  await track.runStarted("s3", "u_cy", "claude", "host", 5);
  await track.usageReported("s3", { input: 1, cached: 0, output: 1 });
  await track.runEnded("s3", "done");
  const s = await userStats("u_cy");
  assert.deepEqual([s.runs, s.done, s.errors, s.input], [2, 1, 1, 1]);
});

test("chat replay is ordered and strips execution data", async () => {
  await track.upsertUser("u_replay", undefined, "Replay");
  await track.sessionStarted("s_replay", "u_replay", "claude", "host", "Replay");
  await record("s_replay", { type: "proposal", text: "private proposal", ts: 1 });
  await record("s_replay", { type: "user", text: "approved", target: "runner", id: "run", ts: 2 });
  await record("s_replay", { type: "agent", text: "reply", ts: 3 });
  assert.deepEqual(await replay("s_replay", 0), [
    { seq: 1, event: { type: "user", text: "approved", ts: 2 } },
    { seq: 2, event: { type: "agent", text: "reply", ts: 3 } },
  ]);
  assert.deepEqual((await replay("s_replay", 1)).map((entry) => entry.seq), [2]);
});
