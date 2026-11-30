import { verify } from "@/lib/auth";
import { query } from "@/lib/db";
import { redis } from "@/lib/redis";
import { replay } from "@/lib/recording";
import { k, sessionExists, watchPresence } from "@/lib/session";

// Public endpoint, so bound the load: per client and per session, in 10 second windows.
async function limited(sid: string, client: string) {
  const [[, a], [, b]] = (await redis.multi()
    .incr(`rl:watch:${sid}`).expire(`rl:watch:${sid}`, 10)
    .incr(`rl:watch:${sid}:${client}`).expire(`rl:watch:${sid}:${client}`, 10)
    .exec())!.filter((_, i) => i % 2 === 0) as [null, number][];
  return a > 300 || b > 30;
}

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const share = verify<{ typ: string; session: string; share?: string; exp: number }>(token);
  if (share?.typ !== "watch" || !share.session || !(share.exp > Date.now())) {
    return new Response("Link invalid or expired", { status: 410 });
  }
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(after) || after < 0) return new Response("Invalid replay position", { status: 400 });
  const viewer = req.headers.get("x-watch-id");
  const client = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || viewer || "anon";
  if (await limited(share.session, client)) return new Response("Slow down", { status: 429, headers: { "Retry-After": "10" } });
  // Owner links carry a share id that must still be current. The short-lived tokens the invite page mints for its read-only view have none.
  if (share.share && !(await query("select 1 as ok from sessions where id = $1 and share_id = $2", [share.session, share.share])).length) return new Response("Link invalid or expired", { status: 410 });
  const events = await replay(share.session, after);
  const live = await sessionExists(share.session);
  if (live && viewer && /^[a-f0-9]{32}$/.test(viewer)) await watchPresence(share.session, viewer);
  // Names only: who is typing right now, so a browser viewer sees the room is active.
  const now = Date.now();
  const typing = live
    ? (await redis.hvals(k(share.session, "presence")))
        .map((v) => JSON.parse(v) as { name: string; typing: boolean; ts: number })
        .filter((p) => p.typing && now - p.ts < 7000).map((p) => p.name.replace(/ \(owner\)$/, ""))
    : [];
  return Response.json({ events, live, typing }, { headers: { "Cache-Control": "no-store" } });
}
