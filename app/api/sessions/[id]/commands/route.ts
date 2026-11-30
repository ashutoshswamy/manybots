import { emit, getMeta, type Catalog, currentMember } from "@/lib/session";

const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const arr = (v: unknown, n: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, n) : []);

// In host mode prompts run on the owner's machine, so the owner publishes what the agent can do there
// (commands, tools, plugins, access level). It rides the event log, so late joiners get it on replay.
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/commands">) {
  const { id } = await ctx.params;
  const m = await currentMember(id, req);
  const meta = await getMeta(id);
  if (!m || m.mid !== (meta.runner ?? meta.owner)) return new Response("forbidden", { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b?.catalog || typeof b.catalog !== "object") return new Response("bad catalog", { status: 400 });
  const c = b.catalog;
  const access = ["files", "web", "everything"].includes(b.access) ? b.access : "files";
  const catalog: Catalog = {
    commands: arr(c.commands, 500).map((x) => ({ name: s(x.name, 80), desc: s(x.desc, 120), source: s(x.source, 40) })),
    tools: arr(c.tools, 300).map((x) => ({ name: s(x.name, 100), group: s(x.group, 40) })),
    plugins: arr(c.plugins, 100).map((x) => ({ name: s(x.name, 60), version: s(x.version, 30) })),
    mcp: arr(c.mcp, 100).map((x) => ({ name: s(x.name, 80), status: s(x.status, 30) })),
    access,
  };
  await emit(id, { type: "catalog", catalog });
  return Response.json({ ok: true });
}
