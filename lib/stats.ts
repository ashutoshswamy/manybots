import { query, type Row } from "./db.ts";

const n = (v: unknown) => Number(v ?? 0);

export type Stats = Awaited<ReturnType<typeof userStats>>;

// Everything the stats page shows, for one user. Ints and float8 casts keep Neon (which returns int8 as strings) and Postgres alike.
export async function userStats(uid: string) {
  const [totals, sessions, daily, agents, modes, tools, recent, people] = await Promise.all([
    query(`select count(*)::int as runs,
             count(*) filter (where status = 'done')::int as done,
             count(*) filter (where status = 'error')::int as errors,
             coalesce(sum(input_tokens), 0)::float8 as input, coalesce(sum(cached_tokens), 0)::float8 as cached,
             coalesce(sum(output_tokens), 0)::float8 as output, coalesce(sum(cost), 0)::float8 as cost,
             coalesce(sum(duration_ms), 0)::float8 as ms, coalesce(sum(files_changed), 0)::int as files,
             coalesce(avg(prompt_chars), 0)::float8 as avg_prompt
           from runs where user_id = $1`, [uid]),
    query(`select count(*) filter (where role = 'owner')::int as owned, count(*) filter (where role <> 'owner')::int as joined
           from members where user_id = $1`, [uid]),
    query(`select to_char(d, 'YYYY-MM-DD') as day, coalesce(r.runs, 0)::int as runs, coalesce(r.tokens, 0)::float8 as tokens
           from generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, interval '1 day') d
           left join (select (started_at at time zone 'utc')::date as day, count(*) as runs, sum(input_tokens + output_tokens) as tokens
                      from runs where user_id = $1 group by 1) r on r.day = d::date
           order by d`, [uid]),
    query(`select agent as label, count(*)::int as runs, coalesce(sum(input_tokens + output_tokens), 0)::float8 as tokens,
             coalesce(sum(cost), 0)::float8 as cost from runs where user_id = $1 group by agent order by runs desc`, [uid]),
    query(`select mode as label, count(*)::int as runs, coalesce(sum(input_tokens + output_tokens), 0)::float8 as tokens,
             coalesce(sum(cost), 0)::float8 as cost from runs where user_id = $1 group by mode order by runs desc`, [uid]),
    query(`select key as label, sum(value::int)::int as count from runs, jsonb_each_text(tools)
           where user_id = $1 group by key order by count desc, key limit 10`, [uid]),
    query(`select s.id, s.agent, s.mode, m.role, m.joined_at,
             (select count(*) from runs r where r.session_id = s.id and r.user_id = $1)::int as prompts,
             coalesce((select sum(input_tokens + output_tokens) from runs r where r.session_id = s.id and r.user_id = $1), 0)::float8 as tokens
           from members m join sessions s on s.id = m.session_id where m.user_id = $1 order by m.joined_at desc limit 8`, [uid]),
    query(`select count(distinct m2.user_id)::int as people from members m1
           join members m2 on m1.session_id = m2.session_id and m2.user_id <> m1.user_id where m1.user_id = $1`, [uid]),
  ]);
  const t = totals[0] ?? {};
  const out = {
    runs: n(t.runs), done: n(t.done), errors: n(t.errors),
    input: n(t.input), cached: n(t.cached), output: n(t.output), cost: n(t.cost), ms: n(t.ms), files: n(t.files), avgPrompt: n(t.avg_prompt),
    owned: n(sessions[0]?.owned), joined: n(sessions[0]?.joined), people: n(people[0]?.people),
    daily: daily.map((r: Row) => ({ day: String(r.day), runs: n(r.runs), tokens: n(r.tokens) })),
    agents: agents.map((r: Row) => ({ label: String(r.label), runs: n(r.runs), tokens: n(r.tokens), cost: n(r.cost) })),
    modes: modes.map((r: Row) => ({ label: String(r.label), runs: n(r.runs), tokens: n(r.tokens), cost: n(r.cost) })),
    tools: tools.map((r: Row) => ({ label: String(r.label), count: n(r.count) })),
    recent: recent.map((r: Row) => ({ id: String(r.id), agent: String(r.agent), mode: String(r.mode), role: String(r.role), at: String(r.joined_at), prompts: n(r.prompts), tokens: n(r.tokens) })),
  };
  return out;
}
