import { clerkClient } from "@clerk/nextjs/server";
import { addDevice } from "@/lib/account";
import { mintUser, rid } from "@/lib/auth";
import { dbEnabled } from "@/lib/db";
import { clientIp, limited } from "@/lib/redis";
import { markRedeemed, redeemCode } from "@/lib/devicecode";
import { upsertUser } from "@/lib/track";

// The desktop app trades the one-time code from the sign-in page for its own long-lived token.
export async function POST(req: Request) {
  if (await limited(`exchange:${clientIp(req)}`, 10, 60)) return new Response("slow down", { status: 429 });
  const { code, device } = await req.json().catch(() => ({}));
  if (typeof code !== "string" || !code || code.length > 64) return new Response("code required", { status: 400 });
  const uid = await redeemCode(code.trim());
  if (!uid) return new Response("code expired or already used", { status: 410 });
  const user = await (await clerkClient()).users.getUser(uid);
  const email = user.primaryEmailAddress?.emailAddress;
  const name = user.fullName || user.username || email || "Someone";
  await upsertUser(uid, email, name);
  const label = typeof device === "string" ? device : "";
  const did = dbEnabled() ? await addDevice(uid, label) : rid();
  const token = mintUser({ uid, name, email, image: user.imageUrl, did });
  await markRedeemed(code.trim()); // only now may the sign-in page say it worked
  return Response.json({ token, name, email, image: user.imageUrl });
}
