import { createInvite } from "@/lib/account";
import { sign, type Invite } from "@/lib/auth";
import { currentMember, emit, getMeta, listGuests } from "@/lib/session";

// Carry the guests of this session into a new one the same owner just started. Nobody is added behind their back:
// each guest's app gets a one-person invite over the old session's stream and joins the new session from there.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (m?.role !== "owner") return new Response("forbidden", { status: 403 });
  const { to } = await req.json().catch(() => ({}));
  if (typeof to !== "string" || !to || to === id) return new Response("bad session", { status: 400 });
  const [from, next] = await Promise.all([getMeta(id), getMeta(to)]);
  if (!from.agent || !next.agent || from.ownerUid !== m.uid || next.ownerUid !== m.uid) return new Response("forbidden", { status: 403 });
  const guests = await listGuests(id);
  const exp = Date.now() + 3_600_000; // they have an hour to be online to take it
  for (const g of guests) {
    const inv: Invite = { typ: "invite", sid: to, role: g.role, exp, jti: await createInvite(to, m.uid, g.role, exp), to: g.mid, from: id };
    await emit(id, { type: "carry", who: m.name, target: g.mid, id: to, role: g.role, text: sign(inv) });
  }
  return Response.json({ sent: guests.length });
}
