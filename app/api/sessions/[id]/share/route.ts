import { getMember, rid, sign } from "@/lib/auth";
import { dbEnabled, query } from "@/lib/db";
import { NEVER, SESSION_TTL } from "@/lib/session";

async function owned(req: Request, ctx: RouteContext<"/api/sessions/[id]/share">) {
  const { id } = await ctx.params;
  const m = getMember(id, req);
  if (m?.role !== "owner") return { error: new Response("forbidden", { status: 403 }) };
  if (!dbEnabled()) return { error: new Response("Session recording requires Postgres", { status: 503 }) };
  return { id, uid: m.uid };
}

// Minting a link replaces the previous one: only the newest share id is accepted by /api/watch.
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/share">) {
  const o = await owned(req, ctx);
  if (o.error) return o.error;
  // The link lasts as long as asked, up to 24 hours, or until revoked. Default: 1 hour.
  const { minutes } = await req.json().catch(() => ({}));
  // 0 means no expiry of its own: it works until revoked (or the session ends, 24 hours after it starts).
  const ms = minutes === 0 ? NEVER : Math.min(Math.max(Number(minutes) || 60, 1), SESSION_TTL / 60) * 60_000;
  const shareId = rid();
  const [session] = await query(
    "update sessions set share_id = $3 where id = $1 and owner_id = $2 and recording_seq > 0 returning id",
    [o.id, o.uid, shareId],
  );
  if (!session) return new Response("Recording unavailable", { status: 404 });
  return Response.json({ token: sign({ typ: "watch", session: o.id, share: shareId, exp: Date.now() + ms }) });
}

// Revokes the current browser link.
export async function DELETE(req: Request, ctx: RouteContext<"/api/sessions/[id]/share">) {
  const o = await owned(req, ctx);
  if (o.error) return o.error;
  await query("update sessions set share_id = null where id = $1 and owner_id = $2", [o.id, o.uid]);
  return Response.json({ ok: true });
}
