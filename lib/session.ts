import { redis } from "./redis";
import { record } from "./recording";
import { getMember, type Member, type Role } from "./auth";
import type { AgentName, Mode } from "./agents";

export const MAX_GUESTS = 5;
export const SESSION_TTL = 86400;
/** "Never expires" for a link: ten years, which outlasts any session. */
export const NEVER = 10 * 365 * 86_400_000;

export { AGENTS, MODES, type AgentName, type Mode } from "./agents";

export type FileChange = { path: string; kind: string; diff?: string };
export type Limit = { name: string; pct: number; resets: number };
export type Usage = { input: number; cached: number; output: number; cost?: number; ms?: number; model?: string; limits: Limit[]; ctx?: number; ctx_max?: number };
export type Catalog = {
  commands: { name: string; desc: string; source: string }[];
  tools: { name: string; group: string }[];
  plugins: { name: string; version: string }[];
  mcp: { name: string; status: string }[];
  access: string;
};
export type Ev = {
  type: string; who?: string; mid?: string; image?: string; role?: string; text?: string; runner?: string; target?: string; ts: number;
  id?: string; name?: string; status?: string; detail?: string;
  files?: FileChange[];
  usage?: Usage;
  catalog?: Catalog;
};

export const k = (sid: string, s: string) => `s:${sid}:${s}`;

export async function createSession(sid: string, agent: AgentName, mode: Mode, owner: string, ownerUid: string) {
  await redis.multi()
    .hset(k(sid, "meta"), { agent, mode, owner, ownerUid })
    .expire(k(sid, "meta"), SESSION_TTL)
    .exec();
}

export const getMeta = async (sid: string) =>
  (await redis.hgetall(k(sid, "meta"))) as { agent?: AgentName; mode?: Mode; owner?: string; ownerUid?: string; runner?: string };

export const sessionExists = async (sid: string) => (await redis.exists(k(sid, "meta"))) === 1;

const PUSH = `local n=redis.call('RPUSH',KEYS[1],ARGV[1])
redis.call('PUBLISH',KEYS[2],n..':'..ARGV[1])
redis.call('EXPIRE',KEYS[1],ARGV[2])
return n`;

export async function emit(sid: string, e: Omit<Ev, "ts">) {
  const event = { ...e, ts: Date.now() };
  // Recording is secondary: a database problem must never break a live session.
  await record(sid, event).catch((error) => console.error("record", error));
  await redis.eval(PUSH, 2, k(sid, "log"), channel(sid), JSON.stringify(event), SESSION_TTL);
}

export const channel = (sid: string) => k(sid, "ch");
export const readLog = (sid: string, from: number) => redis.lrange(k(sid, "log"), from, -1);

/** 1 joined, 0 session gone or full, -1 the owner removed this person: they stay out until the session ends. */
export async function addGuest(sid: string, mid: string, role: string) {
  return (await redis.eval(`
    local old = redis.call('HGET',KEYS[2],ARGV[1])
    if redis.call('EXISTS',KEYS[1]) == 0 then return 0 end
    if redis.call('SISMEMBER',KEYS[4],ARGV[1]) == 1 then return -1 end
    if redis.call('SISMEMBER',KEYS[3],ARGV[1]) == 0 and redis.call('SCARD',KEYS[3]) >= tonumber(ARGV[3]) then return 0 end
    redis.call('SADD',KEYS[3],ARGV[1])
    if old ~= 'editor' then redis.call('HSET',KEYS[2],ARGV[1],ARGV[2]) end
    local ttl = redis.call('TTL',KEYS[1])
    redis.call('EXPIRE',KEYS[2],ttl)
    redis.call('EXPIRE',KEYS[3],ttl)
    return 1
  `, 4, k(sid, "meta"), k(sid, "roles"), k(sid, "guests"), k(sid, "banned"), mid, role, MAX_GUESTS)) as number;
}

export type Cursor = { file: string; row: number; card: string };
type Presence = { mid: string; name: string; role: string; typing: boolean; willing: boolean; cursor?: Cursor; ts: number };

export async function updatePresence(sid: string, m: Member, state: Pick<Presence, "typing" | "willing" | "cursor">) {
  const key = k(sid, "presence");
  const now = Date.now();
  const entry: Presence = { ...state, mid: m.mid, name: m.name, role: m.role, ts: now };
  const result = await redis.multi().hset(key, m.mid, JSON.stringify(entry)).expire(key, 30).hvals(key).exec();
  const raw = (result?.[2]?.[1] ?? []) as string[];
  return raw.map((v) => JSON.parse(v) as Presence).filter((v) => now - v.ts < 7000);
}

/** True while this member's heartbeat is fresh, so a second device is refused until the first one goes quiet (7s, same window as the roster). */
export async function isConnected(sid: string, mid: string) {
  const raw = await redis.hget(k(sid, "presence"), mid);
  return !!raw && Date.now() - (JSON.parse(raw) as Presence).ts < 7000;
}

// Anonymous browser viewers have a short-lived, bounded roster separate from signed-in members.
export async function watchPresence(sid: string, viewer: string) {
  const key = k(sid, "watchers");
  const now = Date.now();
  await redis.multi()
    .zadd(key, now, viewer)
    .zremrangebyscore(key, "-inf", now - 10_000)
    .zremrangebyrank(key, 0, -201)
    .expire(key, 15)
    .exec();
}

export const countWatchers = (sid: string) => redis.zcount(k(sid, "watchers"), Date.now() - 10_000, "+inf");

// The signed token says who someone was at join time. The owner can change that afterwards from the web,
// so the room's own record wins: a removed guest is refused, and a changed role takes effect on the next call.
export async function currentMember(sid: string, req: Request): Promise<Member | null> {
  const m = getMember(sid, req);
  if (!m || m.role === "owner") return m;
  const [role, banned] = await Promise.all([redis.hget(k(sid, "roles"), m.mid), redis.sismember(k(sid, "banned"), m.mid)]);
  if (banned) return null;
  return role === "editor" || role === "viewer" ? { ...m, role: role as Role } : m;
}

// Owner actions from the web. They only touch a session that is still live; the Postgres rows are the lasting record.
export async function setGuestRole(sid: string, mid: string, role: "editor" | "viewer") {
  await redis.eval(`if redis.call('EXISTS',KEYS[1]) == 1 and redis.call('SISMEMBER',KEYS[3],ARGV[1]) == 1 then
    redis.call('HSET',KEYS[2],ARGV[1],ARGV[2]) redis.call('EXPIRE',KEYS[2],redis.call('TTL',KEYS[1])) end`, 3, k(sid, "meta"), k(sid, "roles"), k(sid, "guests"), mid, role);
}

/** The guests of a live session and the role each has. */
export async function listGuests(sid: string) {
  const [mids, roles] = await Promise.all([redis.smembers(k(sid, "guests")), redis.hgetall(k(sid, "roles"))]);
  return mids.map((mid) => ({ mid, role: roles[mid] === "editor" ? ("editor" as const) : ("viewer" as const) }));
}

export async function removeGuest(sid: string, mid: string) {
  await redis.eval(`if redis.call('EXISTS',KEYS[1]) == 1 then
    redis.call('SREM',KEYS[2],ARGV[1]) redis.call('HDEL',KEYS[3],ARGV[1]) redis.call('HDEL',KEYS[4],ARGV[1])
    redis.call('SADD',KEYS[5],ARGV[1]) redis.call('EXPIRE',KEYS[5],redis.call('TTL',KEYS[1])) end`, 5,
    k(sid, "meta"), k(sid, "guests"), k(sid, "roles"), k(sid, "presence"), k(sid, "banned"), mid);
}
