"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteData, removeMember, revokeAllDevices, revokeDevice, revokeInvite, setMemberRole } from "@/lib/account";
import { memberId } from "@/lib/auth";
import { removeGuest, setGuestRole } from "@/lib/session";
import { saveLimits } from "@/lib/usage";

// Server actions are public POST endpoints, so each one proves who is asking before it touches anything.
async function me() {
  const { userId } = await auth();
  if (!userId) throw new Error("sign in required");
  return userId;
}
const field = (f: FormData, name: string) => String(f.get(name) ?? "");
const tokenLimit = (v: string) => { const x = Math.floor(Number(v.replace(/[,_\s]/g, ""))); return v.trim() && x > 0 ? x : null; };

export async function signOutDevice(f: FormData) {
  await revokeDevice(await me(), field(f, "id"));
  revalidatePath("/settings");
}

export async function signOutEverywhere() {
  await revokeAllDevices(await me());
  revalidatePath("/settings");
}

export async function changeRole(f: FormData) {
  const uid = await me(), sid = field(f, "sid"), guest = field(f, "guest"), role = field(f, "role");
  if (role !== "editor" && role !== "viewer") return;
  if (await setMemberRole(uid, sid, guest, role)) await setGuestRole(sid, memberId(sid, guest), role);
  revalidatePath("/team");
}

export async function removeGuestFromSession(f: FormData) {
  const uid = await me(), sid = field(f, "sid"), guest = field(f, "guest");
  if (await removeMember(uid, sid, guest)) await removeGuest(sid, memberId(sid, guest));
  revalidatePath("/team");
}

export async function revokeInviteLink(f: FormData) {
  await revokeInvite(await me(), field(f, "id"));
  revalidatePath("/team");
}

export async function saveUsageLimits(f: FormData) {
  await saveLimits(await me(), field(f, "agent"), tokenLimit(field(f, "daily")), tokenLimit(field(f, "monthly")));
  revalidatePath("/usage");
  revalidatePath("/dashboard");
}

export async function deleteMyData(f: FormData) {
  const uid = await me();
  if (field(f, "confirm").trim().toLowerCase() !== "delete") return;
  await deleteData(uid);
  redirect("/");
}
