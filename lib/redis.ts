import Redis from "ioredis";

const url = process.env.REDIS_URL ?? "redis://localhost:6379";
const g = globalThis as unknown as { redis?: Redis };

export const redis = (g.redis ??= new Redis(url));
// Subscribers need their own connection.
export const newSubscriber = () => redis.duplicate();

/** Fixed-window counter: true once `key` has been hit more than `max` times in `seconds`. */
export async function limited(key: string, max: number, seconds: number) {
  const r = await redis.multi().incr(`rl:${key}`).expire(`rl:${key}`, seconds).exec();
  return Number(r?.[0]?.[1]) > max;
}

/** The caller's address as the platform proxy reports it. */
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anon";
