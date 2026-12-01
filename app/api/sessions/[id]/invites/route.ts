import { sign, type Invite } from "@/lib/auth";
import { dbEnabled, query } from "@/lib/db";
import { createInvite } from "@/lib/account";
import { NEVER, SESSION_TTL, currentMember } from "@/lib/session";

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/invites">) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (m?.role !== "owner") return new Response("forbidden", { status: 403 });
  const { role, minutes } = await req.json().catch(() => ({}));
  if (role !== "editor" && role !== "viewer") return new Response("bad role", { status: 400 });
  // 0 means no expiry of its own: it works until revoked. A session itself still ends 24 hours after it starts.
  const exp = minutes === 0 ? Date.now() + NEVER : Date.now() + Math.min(Math.max(Number(minutes) || 60, 1), SESSION_TTL / 60) * 60_000;
  const inv: Invite = { typ: "invite", sid: id, role, exp, jti: await createInvite(id, m.uid, role, exp) };
  return Response.json({ token: sign(inv), exp: inv.exp });
}

// Revokes every invite link of this session at once. People already inside stay; nobody new can use an old link.
export async function DELETE(req: Request, ctx: RouteContext<"/api/sessions/[id]/invites">) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (m?.role !== "owner") return new Response("forbidden", { status: 403 });
  if (!dbEnabled()) return new Response("Revoking links requires Postgres", { status: 503 });
  await query("update invites set revoked_at = now() where session_id = $1 and revoked_at is null", [id]);
  return Response.json({ ok: true });
}
