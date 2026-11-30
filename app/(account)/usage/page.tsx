import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { dbEnabled } from "@/lib/db";
import { agentUsage } from "@/lib/usage";
import { saveUsageLimits } from "../actions";
import { Alerts, tokens } from "../alerts";
import { NoDb, Panel, Shell, btn } from "../shell";

const tone = { ok: "bg-accent", near: "bg-warn", over: "bg-danger" } as const;

function Meter({ label, used, limit, level }: { label: string; used: number; limit: number | null; level: keyof typeof tone | null }) {
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><span className="tabular-nums text-muted">{tokens(used)}{limit ? ` of ${tokens(limit)}` : ""}</span></div>
      <div className="mt-1 h-2 rounded-full bg-raised" role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit ?? Math.max(used, 1)}>
        <div className={`h-2 rounded-full ${tone[level ?? "ok"]}`} style={{ width: `${limit ? Math.min(100, Math.max(2, (used / limit) * 100)) : 0}%` }} />
      </div>
    </div>
  );
}

async function Report() {
  const { userId } = await auth();
  if (!userId) return null;
  if (!dbEnabled()) return <NoDb />;
  const u = await agentUsage(userId);
  const max = Math.max(1, ...u.agents.flatMap((a) => a.days.map((d) => d.tokens)));
  return (
    <>
      <Alerts alerts={u.alerts} />
      <div className="grid gap-6 md:grid-cols-3">
        {u.agents.map((a) => (
          <Panel key={a.agent} title={a.agent} note={`${tokens(a.days.reduce((s, d) => s + d.tokens, 0))} tokens in 30 days`}>
            <div className="flex h-24 items-end gap-px" role="img" aria-label={`${a.agent} tokens per day, last 30 days`}>
              {a.days.map((d) => (
                <div key={d.day} title={`${d.day}: ${tokens(d.tokens)} tokens${d.cost ? `, $${d.cost.toFixed(2)}` : ""}`} className="flex h-full flex-1 items-end">
                  <div className={`w-full rounded-sm ${d.tokens ? "bg-accent" : "bg-raised"}`} style={{ height: `${d.tokens ? Math.max(6, (d.tokens / max) * 100) : 3}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs text-faint"><span>{u.days[0]}</span><span>{u.days.at(-1)}</span></div>
            <div className="mt-5 space-y-3">
              <Meter label="Today" used={a.today} limit={a.daily} level={a.dailyLevel} />
              <Meter label="This month" used={a.month} limit={a.monthly} level={a.monthlyLevel} />
            </div>
            <form action={saveUsageLimits} className="mt-5 grid gap-3 text-sm">
              <input type="hidden" name="agent" value={a.agent} />
              <label className="grid gap-1">Daily limit (tokens)
                <input name="daily" inputMode="numeric" defaultValue={a.daily ?? ""} placeholder="No limit" className="rounded-ui border border-line bg-bg px-3 py-1.5" />
              </label>
              <label className="grid gap-1">Monthly limit (tokens)
                <input name="monthly" inputMode="numeric" defaultValue={a.monthly ?? ""} placeholder="No limit" className="rounded-ui border border-line bg-bg px-3 py-1.5" />
              </label>
              <button className={`${btn} justify-self-start`}>Save limits</button>
            </form>
          </Panel>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">Counts your own prompts, in UTC days. You get a warning at 80% of a limit and another once it is passed. Limits are alerts only; nothing is blocked.</p>
    </>
  );
}

export default function Page() {
  return (
    <Shell>
      <h1 className="mb-10 display text-4xl md:text-5xl">Usage</h1>
      <Suspense fallback={<p>Loading usage…</p>}><Report /></Suspense>
    </Shell>
  );
}
