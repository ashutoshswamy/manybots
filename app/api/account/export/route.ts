import { auth } from "@clerk/nextjs/server";
import { exportData } from "@/lib/account";
import { dbEnabled } from "@/lib/db";

export async function GET() {
  const { userId } = await auth();
  if (!userId) return new Response("sign in required", { status: 401 });
  if (!dbEnabled()) return new Response("database not configured", { status: 503 });
  return new Response(JSON.stringify(await exportData(userId), null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="manybots-export.json"',
      "Cache-Control": "no-store",
    },
  });
}
