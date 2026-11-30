import { profileImage } from "@/lib/profile";
import { clientIp, limited } from "@/lib/redis";
import { liveUser } from "@/lib/account";
import { memberId, memberToken, rid } from "@/lib/auth";
import { AGENTS, MODES, createSession, emit } from "@/lib/session";
import { sessionStarted, upsertUser } from "@/lib/track";

export async function POST(req: Request) {
  if (await limited(`sessions:${clientIp(req)}`, 20, 60)) return new Response("slow down", { status: 429 });
  const user = await liveUser(req);
  if (!user) return new Response("sign in required", { status: 401 });
  const { agent, mode } = await req.json().catch(() => ({}));
  if (!AGENTS.includes(agent) || !MODES.includes(mode)) return new Response("bad agent/mode", { status: 400 });
  const sid = rid();
  const mid = memberId(sid, user.uid);
  await createSession(sid, agent, mode, mid, user.uid);
  const shown = `${user.name} (owner)`;
  await upsertUser(user.uid, user.email, user.name);
  await sessionStarted(sid, user.uid, agent, mode, user.name);
  await emit(sid, { type: "join", who: shown, mid, image: await profileImage(user), role: "owner", runner: mid });
  return Response.json({ id: sid, mid, role: "owner", agent, mode, token: memberToken({ sid, mid, role: "owner", name: shown, uid: user.uid }) });
}
