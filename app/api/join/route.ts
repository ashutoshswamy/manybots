import { profileImage } from "@/lib/profile";
import { clientIp, limited } from "@/lib/redis";
import { inviteUsable, inviteUsed, liveUser } from "@/lib/account";
import { memberId, memberToken, verify, type Invite } from "@/lib/auth";
import { addGuest, emit, getMeta, isConnected } from "@/lib/session";
import { memberJoined, upsertUser } from "@/lib/track";

export async function POST(req: Request) {
  if (await limited(`join:${clientIp(req)}`, 20, 60)) return new Response("slow down", { status: 429 });
  const user = await liveUser(req);
  if (!user) return new Response("sign in required", { status: 401 });
  const { token, name } = await req.json().catch(() => ({}));
  const inv = verify<Invite>(token);
  if (inv?.typ !== "invite" || (inv.role !== "editor" && inv.role !== "viewer") || !(inv.exp > Date.now())) return new Response("link invalid or expired", { status: 410 });
  // "(owner)" is the relay's label for the session owner, so a guest cannot wear it
  if (!(await inviteUsable(inv.jti))) return new Response("invite revoked", { status: 410 });
  // A carried-forward invite is for one person of the earlier session, so a leaked copy is useless to anyone else.
  if (inv.to && memberId(inv.from ?? "", user.uid) !== inv.to) return new Response("this link is for someone else", { status: 403 });
  const nm = String(name ?? user.name).replace(/\(\s*owner\s*\)/gi, "").trim().slice(0, 40);
  if (!nm) return new Response("name required", { status: 400 });
  const meta = await getMeta(inv.sid);
  if (!meta.agent) return new Response("session ended", { status: 410 });
  if (meta.ownerUid === user.uid) return new Response("you own this session already", { status: 409 });
  const mid = memberId(inv.sid, user.uid);
  if (await isConnected(inv.sid, mid)) return new Response("you are already connected from another device. One account can use one device at a time.", { status: 409 });
  const added = await addGuest(inv.sid, mid, inv.role);
  if (added === -1) return new Response("the host removed you from this session", { status: 403 });
  if (added !== 1) return new Response("session full (5 guests max)", { status: 409 });
  await upsertUser(user.uid, user.email, user.name);
  await memberJoined(inv.sid, user.uid, nm, inv.role);
  await inviteUsed(inv.jti);
  await emit(inv.sid, { type: "join", who: nm, mid, image: await profileImage(user), role: inv.role, runner: meta.runner ?? meta.owner });
  return Response.json({
    id: inv.sid, mid, role: inv.role, agent: meta.agent, mode: meta.mode,
    token: memberToken({ sid: inv.sid, mid, role: inv.role, name: nm, uid: user.uid }),
  });
}
