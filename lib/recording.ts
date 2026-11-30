import { dbEnabled, query } from "./db.ts";
import type { Ev } from "./session";

const recorded = new Set(["join", "chat", "user", "agent", "done", "error"]);

export async function record(sid: string, event: Ev) {
  if (!dbEnabled() || !recorded.has(event.type)) return;
  // Serialize sequence assignment per session so readers can resume without skipping concurrent writes.
  const entry = { ...event, text: event.text?.replaceAll("\0", "\uFFFD"), who: event.who?.replaceAll("\0", "\uFFFD"), runner: undefined, target: undefined, id: undefined };
  await query(`with next as (
    update sessions set recording_seq = recording_seq + 1 where id = $1 returning recording_seq
  )
  insert into session_events (session_id, seq, event)
  select $1, recording_seq, $2::jsonb from next`, [sid, JSON.stringify(entry)]);
}

export async function replay(sid: string, after: number) {
  return (await query(
    "select seq, event from session_events where session_id = $1 and seq > $2 order by seq limit 250",
    [sid, after],
  )) as { seq: number; event: Ev }[];
}
