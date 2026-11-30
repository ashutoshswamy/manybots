import { isRedeemed } from "@/lib/devicecode";
import { clientIp, limited } from "@/lib/redis";

// Lets the sign-in page notice that the desktop app finished, so it can stop showing the code.
export async function GET(req: Request) {
  if (await limited(`status:${clientIp(req)}`, 120, 60)) return new Response("slow down", { status: 429 });
  const code = new URL(req.url).searchParams.get("code");
  if (!code || code.length > 64) return new Response("code required", { status: 400 });
  return Response.json({ redeemed: await isRedeemed(code) });
}
