import { channel, readLog, sessionExists, currentMember } from "@/lib/session";
import { newSubscriber } from "@/lib/redis";
import { replay } from "@/lib/recording";

const headers = { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform" };

export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]/events">) {
  const { id } = await ctx.params;
  if (!await currentMember(id, req)) return new Response("unauthorized", { status: 401 });
  const resume = Number(req.headers.get("last-event-id") ?? 0);
  let last = Number.isSafeInteger(resume) && resume >= 0 ? resume : 0;
  const enc = new TextEncoder();

  if (!(await sessionExists(id))) {
    const initial = last === 0 ? await replay(id, 0) : [];
    if (last === 0 && !initial.length) return new Response("session ended", { status: 410 });
    let batch = initial;
    return new Response(new ReadableStream({
      start(ctl) {
        ctl.enqueue(enc.encode('data: {"type":"archive"}\n\n'));
      },
      async pull(ctl) {
        if (!batch.length) { ctl.close(); return; }
        for (const row of batch) ctl.enqueue(enc.encode(`id: ${row.seq}\ndata: ${JSON.stringify(row.event)}\n\n`));
        last = batch.at(-1)!.seq;
        batch = batch.length === 250 ? await replay(id, last) : [];
      },
    }), { headers });
  }

  const sub = newSubscriber();
  let close = () => sub.disconnect();
  return new Response(new ReadableStream({
    async start(ctl) {
      let closed = false;
      let draining = false;
      let pending = false;
      let ping: ReturnType<typeof setInterval> | undefined;
      close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        sub.disconnect();
        req.signal.removeEventListener("abort", close);
        try { ctl.close(); } catch {}
      };
      const drain = async () => {
        pending = true;
        if (draining || closed) return;
        draining = true;
        try {
          while (pending && !closed) {
            pending = false;
            const batch = await readLog(id, last);
            if (closed) break;
            for (const json of batch) ctl.enqueue(enc.encode(`id: ${++last}\ndata: ${json}\n\n`));
          }
        } catch { close(); }
        finally { draining = false; }
      };
      req.signal.addEventListener("abort", close, { once: true });
      if (req.signal.aborted) { close(); return; }
      sub.on("message", drain);
      sub.on("end", close);
      try {
        await sub.subscribe(channel(id));
        await drain();
        if (!closed) ping = setInterval(async () => {
          try {
            if (!(await sessionExists(id))) close();
            else if (!closed) { ctl.enqueue(enc.encode(": ping\n\n")); void drain(); }
          } catch { close(); }
        }, 15_000);
      } catch { close(); }
    },
    cancel() { close(); },
  }), { headers });
}
