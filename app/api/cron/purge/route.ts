import { timingSafeEqual } from "node:crypto";
import { dbEnabled, query } from "@/lib/db";

export const RETENTION_DAYS = 90;

// Run daily by the platform scheduler (vercel.json), which sends CRON_SECRET as a bearer token.
// Drops recorded chat older than the retention window. Stats (runs, members) are kept.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const sent = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${secret}`);
  if (!secret || sent.length !== want.length || !timingSafeEqual(sent, want)) return new Response("forbidden", { status: 403 });
  if (!dbEnabled()) return Response.json({ deleted: 0 });
  const cutoff = Date.now() - RETENTION_DAYS * 86_400_000;
  const rows = await query("delete from session_events where (event->>'ts')::bigint < $1 returning seq", [cutoff]);
  return Response.json({ deleted: rows.length });
}
