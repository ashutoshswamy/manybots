import { clerkClient } from "@clerk/nextjs/server";
import type { UserToken } from "./auth";

export async function profileImage(user: UserToken) {
  if (user.image) return clerkImage(user.image);
  // Desktop tokens issued before avatars were relayed still work.
  if (!process.env.CLERK_SECRET_KEY) return;
  try {
    return clerkImage((await (await clerkClient()).users.getUser(user.uid)).imageUrl);
  } catch {
    return;
  }
}

function clerkImage(value: string) {
  try {
    const url = new URL(value);
    if (url.origin === "https://img.clerk.com" && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
}
