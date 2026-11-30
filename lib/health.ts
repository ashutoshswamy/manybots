import { stat } from "node:fs/promises";
import path from "node:path";
import { dbEnabled, query } from "./db.ts";
import { redis } from "./redis.ts";

export type State = "up" | "down" | "off";
export type Check = { id: string; name: string; what: string; state: State; ms?: number };

// A dependency that hangs must show as down, not hang the page.
const within = <T,>(work: Promise<T>, ms = 2500) =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

async function probe(id: string, name: string, what: string, run: () => Promise<unknown>): Promise<Check> {
  const t = Date.now();
  try { await within(run()); return { id, name, what, state: "up", ms: Date.now() - t }; }
  catch { return { id, name, what, state: "down", ms: Date.now() - t }; }
}

/** Live checks of what a session needs. This is the current state only; nothing here keeps a history. */
export async function checkHealth(): Promise<{ ok: boolean; checked: string; checks: Check[] }> {
  const checks = await Promise.all([
    probe("relay", "Live sessions", "Starting, joining and streaming a session", () => redis.ping()),
    dbEnabled()
      ? probe("history", "Saved chats and stats", "Session history, usage and account pages", () => query("select 1"))
      : Promise.resolve<Check>({ id: "history", name: "Saved chats and stats", what: "Session history, usage and account pages", state: "off" }),
    // An unpublished build is how a fresh install looks, not an outage, so a missing file reads as "not set up".
    stat(path.join(process.cwd(), "public", "downloads", "manybots-macos-arm64.zip")).then(
      (): Check => ({ id: "download", name: "Mac app download", what: "The packaged app on this site", state: "up" }),
      (): Check => ({ id: "download", name: "Mac app download", what: "The packaged app on this site", state: "off" }),
    ),
    Promise.any(["x86_64", "aarch64"].map((a) => stat(path.join(process.cwd(), "public", "downloads", `manybots-linux-${a}.tar.gz`)))).then(
      (): Check => ({ id: "download-linux", name: "Linux app download", what: "The packaged app on this site", state: "up" }),
      (): Check => ({ id: "download-linux", name: "Linux app download", what: "The packaged app on this site", state: "off" }),
    ),
  ]);
  // "Not configured" is not an outage; a broken dependency is.
  return { ok: checks.every((c) => c.state !== "down"), checked: new Date().toISOString(), checks };
}
