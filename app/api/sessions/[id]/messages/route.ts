import { emit, getMeta, currentMember } from "@/lib/session";
import { dispatch, propose } from "@/lib/control";
import { limited } from "@/lib/redis";

// A prompt only queues work: the event names which member's desktop app must run it.
// A chat message (e.g. tagging a teammate) is just broadcast and never touches the agent.
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/messages">) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (!m) return new Response("unauthorized", { status: 401 });
  // Everything sent lands in the session log, so one member cannot flood it.
  if (await limited(`msg:${id}:${m.mid}`, 20, 10)) return new Response("slow down", { status: 429 });
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 4000) : "";
  if (!text) return new Response("empty", { status: 400 });
  const meta = await getMeta(id);
  if (!meta.agent) return new Response("session ended", { status: 410 });

  if (body.chat === true) {
    await emit(id, { type: "chat", who: m.name, mid: m.mid, text });
    return Response.json({ ok: true });
  }
  if (m.role === "viewer") return new Response("view-only", { status: 403 });
  return m.role === "owner" ? dispatch(id, m, { text }) : propose(id, m, text);
}
