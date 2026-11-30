import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const secret = process.env.MANYBOTS_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "dev-secret");
if (!secret) throw new Error("MANYBOTS_SECRET required in production");

export type Role = "owner" | "editor" | "viewer";
// `to` + `from`: made for one person of an earlier session (carried forward). Only that person can redeem it.
export type Invite = { typ: "invite"; sid: string; role: "editor" | "viewer"; exp: number; jti?: string; to?: string; from?: string };
export type Member = { sid: string; mid: string; role: Role; name: string; uid: string };
export type UserToken = { typ: "user"; uid: string; name: string; email?: string; image?: string; did?: string; exp: number };

export const rid = () => randomBytes(9).toString("base64url");

const mac = (b: string) => createHmac("sha256", secret).update(b).digest("base64url");

export function sign(payload: object): string {
  const b = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${b}.${mac(b)}`;
}

export function verify<T>(token: string | undefined): T | null {
  if (typeof token !== "string") return null;
  const [b, m] = token.split(".");
  if (!b || !m) return null;
  const a = Buffer.from(m), e = Buffer.from(mac(b));
  if (a.length !== e.length || !timingSafeEqual(a, e)) return null;
  try { return JSON.parse(Buffer.from(b, "base64url").toString()); } catch { return null; }
}

// Desktop clients hold their member token and send it as a bearer header.
export const memberToken = (m: Member) => sign(m);

export function getMember(sid: string, req: Request): Member | null {
  const m = verify<Member>(req.headers.get("authorization")?.replace(/^Bearer /, ""));
  return m && m.sid === sid && m.mid && m.uid && ["owner", "editor", "viewer"].includes(m.role) ? m : null;
}

// A person, proven by Clerk on the web and handed to the desktop app once. Lasts 30 days.
export const mintUser = (u: { uid: string; name: string; email?: string; image?: string; did?: string }, now = Date.now()) =>
  sign({ typ: "user", ...u, exp: now + 30 * 86_400_000 } satisfies UserToken);

export function getUser(req: Request, now = Date.now()): UserToken | null {
  const u = verify<UserToken>(req.headers.get("authorization")?.replace(/^Bearer /, ""));
  return u && u.typ === "user" && u.uid && u.exp > now ? u : null;
}

// Stable per person per session, and opaque: the room sees this, never the Clerk user id.
// Rejoining gives the same id, so it can't burn a guest slot twice.
export const memberId = (sid: string, uid: string) => createHmac("sha256", secret).update(`m:${sid}:${uid}`).digest("base64url").slice(0, 12);
