import { dbEnabled, query, type Row } from "./db.ts";
import { getUser, rid, sign, verify, type Invite, type UserToken } from "./auth.ts";

const n = (v: unknown) => Number(v ?? 0);
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

// ---- devices: desktop sign-ins -------------------------------------------------------------

export const addDevice = async (uid: string, label: string) => {
  const id = rid();
  await query("insert into devices (id, user_id, label) values ($1, $2, $3)", [id, uid, label.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60) || "Desktop app"]);
  return id;
};

/**
 * A desktop user token that is still allowed to act. The signature proves who it is; the device row says
 * whether it was signed out since. Tokens without a device (issued before sign-out existed) are refused.
 */
export async function liveUser(req: Request, now = Date.now()): Promise<UserToken | null> {
  const u = getUser(req, now);
  if (!u || !dbEnabled()) return u;
  if (!u.did) return null;
  const live = await query("update devices set last_seen = now() where id = $1 and user_id = $2 and revoked_at is null returning id", [u.did, u.uid]);
  return live.length ? u : null;
}

export async function userDevices(uid: string) {
  const rows = await query("select id, label, created_at, last_seen, revoked_at from devices where user_id = $1 order by created_at desc limit 50", [uid]);
  return rows.map((r: Row) => ({ id: String(r.id), label: String(r.label), created: iso(r.created_at)!, lastSeen: iso(r.last_seen)!, revoked: !!r.revoked_at }));
}

export const revokeDevice = async (uid: string, id: string) =>
  (await query("update devices set revoked_at = now() where id = $1 and user_id = $2 and revoked_at is null returning id", [id, uid])).length === 1;

export const revokeAllDevices = async (uid: string) =>
  (await query("update devices set revoked_at = now() where user_id = $1 and revoked_at is null returning id", [uid])).length;

// ---- invites -------------------------------------------------------------------------------

/** Record an invite so it can be listed and revoked. Returns its id, or undefined when it can't be tracked (no DB, session not stored). */
export async function createInvite(sid: string, uid: string, role: string, exp: number) {
  if (!dbEnabled()) return;
  const id = rid();
  try {
    const made = await query(`insert into invites (id, session_id, role, created_by, expires_at)
      select $1, id, $3, $4, to_timestamp($5::float8 / 1000) from sessions where id = $2 and owner_id = $4 returning id`, [id, sid, role, uid, exp]);
    return made.length ? id : undefined;
  } catch (e) {
    console.error("track invite failed:", e instanceof Error ? e.message : e);
  }
}

/** False once an owner revoked the invite. Links with no id (made before tracking, or without a DB) can't be revoked. */
export async function inviteUsable(jti: string | undefined) {
  if (!jti || !dbEnabled()) return true;
  const rows = await query("select revoked_at from invites where id = $1", [jti]);
  return rows.length === 0 || !rows[0].revoked_at;
}

/** The invite inside a link, if it is genuine, unexpired and not revoked. */
export async function openInvite(token: string, now = Date.now()) {
  const inv = verify<Invite>(token);
  if (inv?.typ !== "invite" || (inv.role !== "editor" && inv.role !== "viewer") || !(inv.exp > now)) return null;
  return (await inviteUsable(inv.jti)) ? inv : null;
}

/** A one-hour read-only link to what was recorded in a session, or null while nothing has been. */
export async function watchLink(sid: string, now = Date.now()) {
  if (!dbEnabled() || (await query("select 1 from sessions where id = $1 and recording_seq > 0", [sid])).length === 0) return null;
  return `/watch/${sign({ typ: "watch", session: sid, exp: now + 3_600_000 })}`;
}

export const inviteUsed = async (jti: string | undefined) => { if (jti && dbEnabled()) await query("update invites set uses = uses + 1 where id = $1", [jti]); };

// ---- team: members and invites of sessions you own -----------------------------------------

export type OwnedSession = Awaited<ReturnType<typeof ownedSessions>>[number];

export async function ownedSessions(uid: string) {
  const [sessions, members, invites] = await Promise.all([
    query("select id, agent, mode, created_at from sessions where owner_id = $1 order by created_at desc limit 20", [uid]),
    query(`select m.session_id, m.user_id, m.name, m.role, m.joined_at from members m join sessions s on s.id = m.session_id
           where s.owner_id = $1 and m.user_id <> $1 order by m.joined_at`, [uid]),
    query(`select i.id, i.session_id, i.role, i.created_at, i.expires_at, i.revoked_at, i.uses from invites i join sessions s on s.id = i.session_id
           where s.owner_id = $1 order by i.created_at desc limit 200`, [uid]),
  ]);
  return sessions.map((s: Row) => ({
    id: String(s.id), agent: String(s.agent), mode: String(s.mode), created: iso(s.created_at)!,
    members: members.filter((m: Row) => m.session_id === s.id).map((m: Row) => ({ uid: String(m.user_id), name: String(m.name), role: String(m.role), joined: iso(m.joined_at)! })),
    invites: invites.filter((i: Row) => i.session_id === s.id).map((i: Row) => ({
      id: String(i.id), role: String(i.role), created: iso(i.created_at)!, expires: iso(i.expires_at)!, uses: n(i.uses),
      state: i.revoked_at ? "revoked" : new Date(String(i.expires_at)).getTime() <= Date.now() ? "expired" : "active",
    })),
  }));
}

const ownsSession = async (uid: string, sid: string) => (await query("select 1 from sessions where id = $1 and owner_id = $2", [sid, uid])).length === 1;

/** Owner-only. Returns false when the caller doesn't own the session or the person isn't a guest in it. */
export async function setMemberRole(uid: string, sid: string, guest: string, role: "editor" | "viewer") {
  if (!(await ownsSession(uid, sid))) return false;
  return (await query("update members set role = $4 where session_id = $1 and user_id = $2 and user_id <> $3 returning user_id", [sid, guest, uid, role])).length === 1;
}

export async function removeMember(uid: string, sid: string, guest: string) {
  if (!(await ownsSession(uid, sid))) return false;
  return (await query("delete from members where session_id = $1 and user_id = $2 and user_id <> $3 returning user_id", [sid, guest, uid])).length === 1;
}

export async function revokeInvite(uid: string, id: string) {
  return (await query(`update invites set revoked_at = now() where id = $1 and revoked_at is null
    and session_id in (select id from sessions where owner_id = $2) returning id`, [id, uid])).length === 1;
}

// ---- history: sessions you were in, with the full chat -------------------------------------

export async function sessionHistory(uid: string) {
  const rows = await query(`select s.id, s.agent, s.mode, s.created_at, m.role, o.name as owner,
      (select count(*) from session_events e where e.session_id = s.id and e.event ->> 'type' = 'user')::int as prompts,
      s.recording_seq::int as events
    from members m join sessions s on s.id = m.session_id left join users o on o.id = s.owner_id
    where m.user_id = $1 order by s.created_at desc limit 100`, [uid]);
  return rows.map((r: Row) => ({ id: String(r.id), agent: String(r.agent), mode: String(r.mode), created: iso(r.created_at)!, role: String(r.role), owner: r.owner ? String(r.owner) : "Someone", prompts: n(r.prompts), events: n(r.events) }));
}

/** The chat of one session, only if you are in it. null means "not yours", an empty list means "nothing recorded". */
export async function sessionChat(uid: string, sid: string, after = 0) {
  const [s] = await query(`select s.id, s.agent, s.mode, s.created_at, m.role from members m join sessions s on s.id = m.session_id
    where m.user_id = $1 and s.id = $2`, [uid, sid]);
  if (!s) return null;
  const events = await query("select seq, event from session_events where session_id = $1 and seq > $2 order by seq limit 250", [sid, after]);
  return { id: String(s.id), agent: String(s.agent), mode: String(s.mode), created: iso(s.created_at)!, role: String(s.role), events: events as { seq: number; event: import("./session").Ev }[] };
}

// ---- your data: export and delete ----------------------------------------------------------

export async function exportData(uid: string) {
  const [user, devices, sessions, members, runs, limits, chats] = await Promise.all([
    query("select id, email, name, created_at, last_seen from users where id = $1", [uid]),
    query("select id, label, created_at, last_seen, revoked_at from devices where user_id = $1 order by created_at", [uid]),
    query("select s.id, s.owner_id = $1 as owned, s.agent, s.mode, s.created_at from sessions s join members m on m.session_id = s.id where m.user_id = $1 order by s.created_at", [uid]),
    query("select session_id, name, role, joined_at from members where user_id = $1 order by joined_at", [uid]),
    query("select session_id, agent, mode, prompt_chars, status, started_at, ended_at, input_tokens, cached_tokens, output_tokens, cost, duration_ms, model, tools, files_changed from runs where user_id = $1 order by started_at", [uid]),
    query("select agent, daily_tokens, monthly_tokens from usage_limits where user_id = $1 order by agent", [uid]),
    // Chats of sessions you own are yours to take; in other people's sessions your export holds only your own runs.
    query("select e.session_id, e.seq, e.event from session_events e join sessions s on s.id = e.session_id where s.owner_id = $1 order by e.session_id, e.seq", [uid]),
  ]);
  return { exportedAt: new Date().toISOString(), user: user[0] ?? null, devices, sessions, memberships: members, runs, usageLimits: limits, ownedSessionChats: chats };
}

/** Removes everything we hold about a person. Sessions they own go too, taking their members, runs and chat with them. */
export async function deleteData(uid: string) {
  await query("delete from sessions where owner_id = $1", [uid]);
  await query("delete from runs where user_id = $1", [uid]);
  await query("delete from members where user_id = $1", [uid]);
  await query("delete from users where id = $1", [uid]); // devices and limits follow
}
