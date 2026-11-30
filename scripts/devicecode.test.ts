// Talks to the real Redis in REDIS_URL, so it is skipped unless that is set (npm test loads .env.local).
import { test } from "node:test";
import assert from "node:assert/strict";

const live = !!process.env.REDIS_URL;

test("a sign-in code works once, and the page is told only after the app finishes", { skip: !live && "REDIS_URL not set" }, async () => {
  const { issueCode, redeemCode, markRedeemed, isRedeemed } = await import("../lib/devicecode.ts");
  const { redis } = await import("../lib/redis.ts");
  const code = await issueCode("user_test");
  assert.equal(await isRedeemed(code), false, "not redeemed before the app comes");
  assert.equal(await redeemCode(code), "user_test");
  assert.equal(await isRedeemed(code), false, "the app has the code but has not finished: the page must keep waiting");
  assert.equal(await redeemCode(code), null, "second use is refused");
  await markRedeemed(code);
  assert.equal(await isRedeemed(code), true, "now the page may say it worked");
  assert.equal(await isRedeemed("someone-elses-code"), false);
  redis.disconnect();
});
