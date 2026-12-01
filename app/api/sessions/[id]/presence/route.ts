import { redis } from "@/lib/redis";
import { countWatchers, getMeta, k, updatePresence, currentMember } from "@/lib/session";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (!m) return new Response("unauthorized", { status: 401 });
  const meta = await getMeta(id);
  if (!meta.agent) return new Response("session ended", { status: 410 });
  const body = await req.json().catch(() => null);
  const c = body?.cursor;
  const cursor = c && typeof c.file === "string" && c.file.length <= 300 && typeof c.card === "string" && /^[\w-]{12}$/.test(c.card)
    && Number.isInteger(c.row) && c.row >= 0 && c.row < 8000 ? { file: c.file, row: c.row, card: c.card } : undefined;
  const [members, busy, watchers, live] = await Promise.all([
    updatePresence(id, m, { typing: body?.typing === true, willing: m.role === "editor" && body?.willing === true, cursor }),
    redis.exists(k(id, "busy")),
    countWatchers(id),
    redis.hget(k(id, "live"), "v"),
  ]);
  return Response.json({ runner: meta.runner ?? meta.owner, members, busy: busy === 1, watchers, live: Number(live) || 0 });
}
