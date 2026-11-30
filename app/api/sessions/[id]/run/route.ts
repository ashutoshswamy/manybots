import { rid } from "@/lib/auth";
import { lease } from "@/lib/control";
import { emit, type FileChange, type Usage, currentMember } from "@/lib/session";
import { filesChanged, runEnded, toolFinished, usageReported } from "@/lib/track";

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

// The runner's app streams agent output here. Only the member holding the run lock may write.
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/run">) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  if (!m) return new Response("unauthorized", { status: 401 });
  if (m.role === "viewer") return new Response("view-only", { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b.runId !== "string" || !/^[\w-]{12}$/.test(b.runId)) return new Response("bad run id", { status: 400 });
  if (!(await lease(id, m.mid, b.runId, b.kind === "claim" ? "claim" : "renew"))) return new Response("not the runner", { status: 403 });
  switch (b.kind) {
    case "claim":
    case "heartbeat": break;
    case "chunk":
      await emit(id, { type: "agent", text: str(b.text, 20000) });
      break;
    case "tool":
      await emit(id, {
        type: "tool", id: str(b.id, 80), name: str(b.name, 60), status: str(b.status, 12),
        text: str(b.text, 300), detail: str(b.detail, 4000),
      });
      if ((b.status === "ok" || b.status === "error") && typeof b.name === "string") await toolFinished(id, b.name.slice(0, 60));
      break;
    case "files": {
      const files: FileChange[] = (Array.isArray(b.files) ? b.files : []).slice(0, 200)
        .map((f: FileChange) => ({ path: str(f?.path, 300) ?? "", kind: str(f?.kind, 10) ?? "modified", diff: str(f?.diff, 8000) }));
      await emit(id, { type: "files", id: rid(), files });
      await filesChanged(id, files.length);
      break;
    }
    case "usage": {
      const u = b.usage ?? {};
      const usage: Usage = {
        input: num(u.input), cached: num(u.cached), output: num(u.output),
        cost: u.cost == null ? undefined : num(u.cost), ms: u.ms == null ? undefined : num(u.ms), model: str(u.model, 60),
        ctx: u.ctx == null ? undefined : num(u.ctx), ctx_max: u.ctx_max == null ? undefined : num(u.ctx_max),
        limits: (Array.isArray(u.limits) ? u.limits : []).slice(0, 4)
          .map((l: { name?: string; pct?: number; resets?: number }) => ({ name: str(l?.name, 20) ?? "", pct: Math.min(num(l?.pct), 100), resets: num(l?.resets) })),
      };
      await emit(id, { type: "usage", usage });
      await usageReported(id, usage);
      break;
    }
    case "done": await emit(id, { type: "done" }); await runEnded(id, "done"); await lease(id, m.mid, b.runId, "finish"); return Response.json({ ok: true });
    case "error": await emit(id, { type: "error", text: str(b.text, 2000) }); await runEnded(id, "error"); await lease(id, m.mid, b.runId, "finish"); return Response.json({ ok: true });
    default: return new Response("bad kind", { status: 400 });
  }
  return Response.json({ ok: true });
}
