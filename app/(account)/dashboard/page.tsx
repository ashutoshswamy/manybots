import { Suspense } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { dbEnabled } from "@/lib/db";
import { userStats, type Stats } from "@/lib/stats";
import { agentUsage } from "@/lib/usage";
import { Alerts } from "../alerts";
import { Shell } from "../shell";

const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const span = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-ui border border-line bg-surface p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      {note && <div className="mt-1 text-xs text-faint">{note}</div>}
    </div>
  );
}

function Bars({ title, rows, unit }: { title: string; rows: { label: string; value: number; note?: string }[]; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-ui border border-line bg-surface p-5">
      <h2 className="font-medium">{title}</h2>
      {rows.length === 0 ? <p className="mt-3 text-sm text-faint">Nothing yet.</p> : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex justify-between text-sm">
                <span>{r.label}</span>
                <span className="tabular-nums text-muted">{r.value} {unit}{r.note ? `, ${r.note}` : ""}</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-raised">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Daily({ days }: { days: Stats["daily"] }) {
  const max = Math.max(1, ...days.map((d) => d.runs));
  const total = days.reduce((a, d) => a + d.runs, 0);
  return (
    <section className="rounded-ui border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-medium">Prompts per day</h2>
        <span className="text-sm text-muted">{total} in the last 30 days</span>
      </div>
      <div className="mt-4 flex h-32 items-end gap-1">
        {days.map((d) => (
          <div key={d.day} title={`${d.day}: ${d.runs} prompts, ${tokens(d.tokens)} tokens`} className="flex h-full flex-1 items-end">
            <div className={`w-full rounded-sm ${d.runs ? "bg-accent" : "bg-raised"}`}
              style={{ height: `${d.runs ? Math.max(6, (d.runs / max) * 100) : 3}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-faint"><span>{days[0]?.day}</span><span>{days.at(-1)?.day}</span></div>
    </section>
  );
}

async function Report() {
  const { userId } = await auth();
  if (!userId) return null; // proxy.ts already sent signed-out visitors to sign in
  if (!dbEnabled()) return <p className="rounded-ui border border-line p-6">The database is not configured yet. Set DATABASE_URL and run <code>npm run db:migrate</code>.</p>;
  const [user, s, usage] = await Promise.all([currentUser(), userStats(userId), agentUsage(userId)]);
  const name = user?.firstName || user?.username || "there";
  const success = s.runs ? Math.round((s.done / s.runs) * 100) : 0;
  return (
    <>
      <Alerts alerts={usage.alerts} link />
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="display text-4xl md:text-5xl">Dashboard</h1>
          <p className="mt-1 text-muted">Hi {name}. These numbers are only yours, across every session.</p>
        </div>
      </header>
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Sessions" value={String(s.owned + s.joined)} note={`${s.owned} started, ${s.joined} joined`} />
        <Tile label="Prompts" value={String(s.runs)} note={s.runs ? `${success}% finished cleanly` : undefined} />
        <Tile label="Tokens" value={tokens(s.input + s.output)} note={`${tokens(s.cached)} more from cache`} />
        <Tile label="Time working" value={span(s.ms)} />
        <Tile label="Cost at list price" value={`$${s.cost.toFixed(2)}`} note="Claude only. Not billed on a subscription." />
        <Tile label="Files changed" value={String(s.files)} />
        <Tile label="People worked with" value={String(s.people)} />
        <Tile label="Average prompt" value={`${Math.round(s.avgPrompt)} chars`} />
      </div>
      <div className="mt-6"><Daily days={s.daily} /></div>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Bars title="Agents" unit="prompts" rows={s.agents.map((a) => ({ label: a.label, value: a.runs, note: `${tokens(a.tokens)} tokens` }))} />
        <Bars title="Who runs the agent" unit="prompts" rows={s.modes.map((a) => ({ label: a.label === "host" ? "Host runs it" : "Everyone runs their own", value: a.runs }))} />
        <Bars title="Tools used most" unit="calls" rows={s.tools.map((t) => ({ label: t.label, value: t.count }))} />
      </div>
      <section className="mt-6 overflow-x-auto rounded-ui border border-line bg-surface">
        <h2 className="p-5 pb-3 font-medium">Recent sessions</h2>
        {s.recent.length === 0 ? <p className="px-5 pb-5 text-sm text-faint">No sessions yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr><th className="px-5 py-2 font-normal">Started</th><th className="font-normal">Agent</th><th className="font-normal">Mode</th><th className="font-normal">Your role</th><th className="font-normal">Your prompts</th><th className="px-5 font-normal">Tokens</th></tr>
            </thead>
            <tbody>
              {s.recent.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-5 py-2">{new Date(r.at).toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td>{r.agent}</td><td>{r.mode === "host" ? "host runs" : "own machine"}</td><td>{r.role}</td>
                  <td className="tabular-nums">{r.prompts}</td><td className="px-5 tabular-nums">{tokens(r.tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

export default function Page() {
  return (
    <Shell>
      <Suspense fallback={<p>Loading your usage…</p>}>
        <Report />
      </Suspense>
    </Shell>
  );
}
