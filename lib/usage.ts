import { query, type Row } from "./db.ts";
import { AGENTS } from "./agents.ts";

const n = (v: unknown) => Number(v ?? 0);

export type Level = "ok" | "near" | "over";
export const NEAR = 0.8;

export const levelOf = (used: number, limit: number | null): Level | null =>
  limit == null || limit <= 0 ? null : used >= limit ? "over" : used >= limit * NEAR ? "near" : "ok";

/** Tokens per agent per UTC day for the last 30 days, plus today and month-to-date against the user's limits. */
export async function agentUsage(uid: string) {
  const [series, spent, limits] = await Promise.all([
    query(`select to_char(d, 'YYYY-MM-DD') as day, a.agent, coalesce(r.tokens, 0)::float8 as tokens, coalesce(r.cost, 0)::float8 as cost
           from generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, interval '1 day') d
           cross join unnest($2::text[]) as a(agent)
           left join (select (started_at at time zone 'utc')::date as day, agent, sum(input_tokens + output_tokens) as tokens, sum(cost) as cost
                      from runs where user_id = $1 group by 1, 2) r on r.day = d::date and r.agent = a.agent
           order by d, a.agent`, [uid, [...AGENTS]]),
    query(`select agent,
             coalesce(sum(input_tokens + output_tokens) filter (where (started_at at time zone 'utc')::date = (now() at time zone 'utc')::date), 0)::float8 as today,
             coalesce(sum(input_tokens + output_tokens) filter (where date_trunc('month', started_at at time zone 'utc') = date_trunc('month', now() at time zone 'utc')), 0)::float8 as month
           from runs where user_id = $1 group by agent`, [uid]),
    query("select agent, daily_tokens, monthly_tokens from usage_limits where user_id = $1", [uid]),
  ]);
  const days = [...new Set(series.map((r: Row) => String(r.day)))];
  const agents = AGENTS.map((agent) => {
    const used = spent.find((r: Row) => r.agent === agent);
    const lim = limits.find((r: Row) => r.agent === agent);
    const daily = lim?.daily_tokens == null ? null : n(lim.daily_tokens);
    const monthly = lim?.monthly_tokens == null ? null : n(lim.monthly_tokens);
    const today = n(used?.today), month = n(used?.month);
    return {
      agent, today, month, daily, monthly, dailyLevel: levelOf(today, daily), monthlyLevel: levelOf(month, monthly),
      days: series.filter((r: Row) => r.agent === agent).map((r: Row) => ({ day: String(r.day), tokens: n(r.tokens), cost: n(r.cost) })),
    };
  });
  const alerts = agents.flatMap((a) => [
    a.dailyLevel && a.dailyLevel !== "ok" ? { agent: a.agent, period: "today", level: a.dailyLevel, used: a.today, limit: a.daily! } : null,
    a.monthlyLevel && a.monthlyLevel !== "ok" ? { agent: a.agent, period: "this month", level: a.monthlyLevel, used: a.month, limit: a.monthly! } : null,
  ]).filter((a) => a !== null);
  return { days, agents, alerts };
}

export type Alert = Awaited<ReturnType<typeof agentUsage>>["alerts"][number];

/** null clears a limit. Rows with no limits left are removed. */
export async function saveLimits(uid: string, agent: string, daily: number | null, monthly: number | null) {
  if (!(AGENTS as readonly string[]).includes(agent)) return false;
  await query("insert into users (id) values ($1) on conflict do nothing", [uid]); // signed in on the web, maybe never in the app
  if (daily == null && monthly == null) { await query("delete from usage_limits where user_id = $1 and agent = $2", [uid, agent]); return true; }
  await query(`insert into usage_limits (user_id, agent, daily_tokens, monthly_tokens) values ($1, $2, $3, $4)
    on conflict (user_id, agent) do update set daily_tokens = excluded.daily_tokens, monthly_tokens = excluded.monthly_tokens`, [uid, agent, daily, monthly]);
  return true;
}
