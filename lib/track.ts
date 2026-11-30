import { query } from "./db.ts";

// Stats are secondary: a database problem must never break a live session, so every write is swallowed and logged.
async function safe(what: string, run: () => Promise<unknown>) {
  try { await run(); } catch (e) { console.error(`track ${what} failed:`, e instanceof Error ? e.message : e); }
}

// The run currently in progress for a session. The run lock guarantees there is at most one.
const OPEN = "(select id from runs where session_id = $1 and status = 'running' order by started_at desc limit 1)";

export const upsertUser = (id: string, email: string | undefined, name: string) => safe("user", () =>
  query(`insert into users (id, email, name) values ($1, $2, $3)
         on conflict (id) do update set email = excluded.email, name = excluded.name, last_seen = now()`, [id, email ?? null, name]));

export const sessionStarted = (sid: string, uid: string, agent: string, mode: string, name: string) => safe("session", async () => {
  await query("insert into sessions (id, owner_id, agent, mode) values ($1, $2, $3, $4) on conflict do nothing", [sid, uid, agent, mode]);
  await query("insert into members (session_id, user_id, name, role) values ($1, $2, $3, 'owner') on conflict do nothing", [sid, uid, name]);
});

export const memberJoined = (sid: string, uid: string, name: string, role: string) => safe("join", () =>
  query(`insert into members (session_id, user_id, name, role) values ($1, $2, $3, $4)
         on conflict (session_id, user_id) do update set name = excluded.name`, [sid, uid, name, role]));

export const runStarted = (sid: string, uid: string, agent: string, mode: string, chars: number) => safe("run", async () => {
  // a run left open by a crashed runner would hide the new one from the updates below
  await query("update runs set status = 'error', ended_at = now() where session_id = $1 and status = 'running'", [sid]);
  await query("insert into runs (session_id, user_id, agent, mode, prompt_chars) values ($1, $2, $3, $4, $5)", [sid, uid, agent, mode, chars]);
});

// Counted once per call, when it finishes (every tool ends in ok or error).
export const toolFinished = (sid: string, name: string) => safe("tool", () =>
  query(`update runs set tools = jsonb_set(tools, array[$2::text], to_jsonb(coalesce((tools ->> $2)::int, 0) + 1))
         where id = ${OPEN}`, [sid, name]));

export const filesChanged = (sid: string, n: number) => safe("files", () =>
  query(`update runs set files_changed = files_changed + $2 where id = ${OPEN}`, [sid, n]));

export type UsageIn = { input: number; cached: number; output: number; cost?: number; ms?: number; model?: string };
export const usageReported = (sid: string, u: UsageIn) => safe("usage", () =>
  query(`update runs set input_tokens = input_tokens + $2, cached_tokens = cached_tokens + $3, output_tokens = output_tokens + $4,
         cost = coalesce(cost, 0) + coalesce($5::numeric, 0), duration_ms = coalesce(duration_ms, 0) + coalesce($6::bigint, 0),
         model = coalesce($7, model) where id = ${OPEN}`, [sid, u.input, u.cached, u.output, u.cost ?? null, u.ms ?? null, u.model ?? null]));

export const runEnded = (sid: string, status: "done" | "error") => safe("end", () =>
  query(`update runs set status = $2, ended_at = now() where id = ${OPEN}`, [sid, status]));
