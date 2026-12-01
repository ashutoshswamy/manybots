import { redis } from "@/lib/redis";
import { currentMember, getMeta, k } from "@/lib/session";

// What the machine running the agent chooses to show the room: the tail of its terminal and a snapshot of its browser.
// Short-lived by design (it is only the latest frame), so it never touches the event log or the recording.
const TTL = 20;
const MAX = { term: 16_000, shot: 240_000, url: 500, title: 200 };
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  const meta = await getMeta(id);
  if (!m || !meta.agent) return new Response("unauthorized", { status: 401 });
  if (m.mid !== (meta.runner ?? meta.owner)) return new Response("forbidden", { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad body", { status: 400 });
  const key = k(id, "live");
  if (b.on === false) { await redis.del(key); return Response.json({ ok: true }); }
  const shot = str(b.shot, MAX.shot);
  const fields: Record<string, string> = {};
  if ("term" in b) fields.term = str(b.term, MAX.term);
  if ("url" in b) { fields.url = str(b.url, MAX.url); fields.title = str(b.title, MAX.title); fields.shot = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]*$/.test(shot) ? shot : ""; }
  const v = await redis.hincrby(key, "v", 1);
  const tx = redis.multi();
  if (Object.keys(fields).length) tx.hset(key, fields);
  await tx.expire(key, TTL).exec();
  return Response.json({ v });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await currentMember(id, req))) return new Response("unauthorized", { status: 401 });
  const h = await redis.hgetall(k(id, "live"));
  return Response.json({ v: Number(h.v) || 0, term: h.term ?? "", url: h.url ?? "", title: h.title ?? "", shot: h.shot ?? "" });
}
