import { redis } from "./redis.ts";
import { rid } from "./auth.ts";

// Hands a signed-in browser session to the desktop app: the app gets a short code, trades it once for a token.
const key = (code: string) => `auth:code:${code}`;

export async function issueCode(uid: string) {
  const code = rid();
  await redis.set(key(code), uid, "EX", 120);
  return code;
}

const doneKey = (code: string) => `auth:done:${code}`;

/** Single use: reading it deletes it, so a leaked code can't be replayed. */
export const redeemCode = (code: string) => redis.getdel(key(code));

/** Called only once the app really has its token, so the sign-in page never claims success early. */
export const markRedeemed = (code: string) => redis.set(doneKey(code), "1", "EX", 600);

/** True once the desktop app has finished signing in with this code. The code is 72 random bits, so it works as its own capability. */
export async function isRedeemed(code: string) {
  return (await redis.exists(doneKey(code))) === 1;
}
