import { checkHealth } from "@/lib/health";

// For uptime monitors: 200 while every configured dependency answers, 503 otherwise.
export async function GET() {
  const health = await checkHealth();
  return Response.json(health, { status: health.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
