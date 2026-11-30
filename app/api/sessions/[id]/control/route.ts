import { currentMember } from "@/lib/session";
import { dispatch, handoff } from "@/lib/control";
import { emit } from "@/lib/session";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (m?.role !== "owner") return new Response("forbidden", { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body.mid !== "string" || !/^[\w-]{12}$/.test(body.mid)) return new Response("bad member", { status: 400 });
  if (body.action === "handoff") {
    if (!(await handoff(id, body.mid))) return new Response("Hand-off requires an idle host session and an available editor", { status: 409 });
    await emit(id, { type: "handoff", mid: body.mid, runner: body.mid });
    return Response.json({ ok: true });
  }
  if (!["approve", "reject"].includes(body.action) || typeof body.id !== "string" || !/^[\w-]{12}$/.test(body.id)) {
    return new Response("bad action", { status: 400 });
  }
  return dispatch(id, m, { mid: body.mid, id: body.id, reject: body.action === "reject" });
}
