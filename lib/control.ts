import { redis } from "./redis";
import { rid, type Member } from "./auth";
import { emit, k, SESSION_TTL, type AgentName, type Mode } from "./session";
import { runStarted } from "./track";

type Proposal = { id?: string; mid: string; uid: string; who: string; text: string };

export async function propose(sid: string, m: Member, text: string) {
  const id = rid();
  const proposal: Proposal = { mid: m.mid, uid: m.uid, who: m.name, text };
  // At most one outstanding proposal per guest.
  const accepted = await redis.set(k(sid, `proposal:${m.mid}`), JSON.stringify({ ...proposal, id }), "EX", SESSION_TTL, "NX");
  if (!accepted) return new Response("You already have a pending prompt", { status: 409 });
  await emit(sid, { type: "proposal", id, mid: m.mid, who: m.name, text });
  return Response.json({ ok: true }, { status: 202 });
}

const SELECT = `
local mode = redis.call('HGET',KEYS[1],'mode')
if not mode then return 'ended' end
local person = ARGV[1]
local prompt = nil
if ARGV[3] ~= '' then
  local saved = redis.call('GET',KEYS[3])
  if not saved then return 'missing' end
  prompt = cjson.decode(saved)
  if prompt.id ~= ARGV[3] then return 'missing' end
  if ARGV[4] == 'reject' then
    redis.call('DEL',KEYS[3])
    return 'rejected'
  end
  person = prompt.mid
end
if redis.call('EXISTS',KEYS[2]) == 1 then return 'busy' end
local owner = redis.call('HGET',KEYS[1],'owner')
local runner = person
if mode == 'host' then runner = redis.call('HGET',KEYS[1],'runner') or owner end
if mode == 'host' and runner ~= owner then
  local live = redis.call('HGET',KEYS[4],runner)
  if not live then return 'away' end
  local p = cjson.decode(live)
  if not p.willing or tonumber(ARGV[5]) - p.ts >= 7000 then return 'away' end
end
redis.call('SET',KEYS[2],runner..':'..ARGV[2]..':queued','EX',45)
if prompt then redis.call('DEL',KEYS[3]) end
return cjson.encode({runner=runner, agent=redis.call('HGET',KEYS[1],'agent'), mode=mode, prompt=prompt})
`;

export async function dispatch(sid: string, owner: Member, input: { text: string } | { mid: string; id: string; reject: boolean }) {
  const runId = rid();
  const mid = "mid" in input ? input.mid : owner.mid;
  const proposalId = "id" in input ? input.id : "";
  const result = await redis.eval(SELECT, 4, k(sid, "meta"), k(sid, "busy"), k(sid, `proposal:${mid}`),
    k(sid, "presence"), owner.mid, runId, proposalId, "reject" in input && input.reject ? "reject" : "run", Date.now()) as string;
  if (result === "ended") return new Response("session ended", { status: 410 });
  if (result === "missing") return new Response("prompt already resolved", { status: 409 });
  if (result === "busy") return new Response("agent busy", { status: 409 });
  if (result === "away") return new Response("runner unavailable", { status: 409 });
  if (result === "rejected") {
    await emit(sid, { type: "resolved", id: proposalId, status: "rejected" });
    return Response.json({ ok: true });
  }
  const { runner, agent, mode, prompt } = JSON.parse(result) as { runner: string; agent: AgentName; mode: Mode; prompt?: Proposal };
  const text = prompt?.text ?? ("text" in input ? input.text : "");
  await runStarted(sid, prompt?.uid ?? owner.uid, agent, mode, text.length);
  try {
    await emit(sid, { type: "user", id: runId, who: prompt?.who ?? owner.name, mid, text, target: runner });
  } catch (error) {
    // Restore only a reservation the runner has not claimed.
    if (await lease(sid, runner, runId, "cancel") && prompt) {
      await redis.set(k(sid, `proposal:${mid}`), JSON.stringify(prompt), "EX", SESSION_TTL, "NX");
    }
    throw error;
  }
  if (proposalId) await emit(sid, { type: "resolved", id: proposalId, status: "approved" });
  return Response.json({ ok: true }, { status: 202 });
}

export async function handoff(sid: string, mid: string) {
  // Keep ownership and approval authority with the owner.
  const ok = await redis.eval(`
    if redis.call('HGET',KEYS[1],'mode') ~= 'host' or redis.call('EXISTS',KEYS[2]) == 1 then return 0 end
    if redis.call('HGET',KEYS[1],'owner') ~= ARGV[1] then
      local raw = redis.call('HGET',KEYS[3],ARGV[1])
      if redis.call('HGET',KEYS[4],ARGV[1]) ~= 'editor' or not raw then return 0 end
      local p = cjson.decode(raw)
      if not p.willing or tonumber(ARGV[2]) - p.ts >= 7000 then return 0 end
    end
    redis.call('HSET',KEYS[1],'runner',ARGV[1])
    return 1
  `, 4, k(sid, "meta"), k(sid, "busy"), k(sid, "presence"), k(sid, "roles"), mid, Date.now());
  return ok === 1;
}

export async function lease(sid: string, mid: string, id: string, action: "claim" | "renew" | "finish" | "cancel") {
  return (await redis.eval(`
    local expected = ARGV[1] .. ((ARGV[2] == 'claim' or ARGV[2] == 'cancel') and ':queued' or ':active')
    if redis.call('GET',KEYS[1]) ~= expected then return 0 end
    if ARGV[2] == 'finish' or ARGV[2] == 'cancel' then redis.call('DEL',KEYS[1])
    else redis.call('SET',KEYS[1],ARGV[1]..':active','EX',300) end
    return 1
  `, 1, k(sid, "busy"), `${mid}:${id}`, action)) === 1;
}
