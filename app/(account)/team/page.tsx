import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { ownedSessions } from "@/lib/account";
import { dbEnabled } from "@/lib/db";
import { changeRole, removeGuestFromSession, revokeInviteLink } from "../actions";
import { NoDb, Panel, Shell, btn, dangerBtn, when } from "../shell";

async function Teams() {
  const { userId } = await auth();
  if (!userId) return null;
  if (!dbEnabled()) return <NoDb />;
  const sessions = await ownedSessions(userId);
  if (!sessions.length) return <p className="text-muted">You have not started a session yet. Sessions you start, with the people in them and the invite links you made, are managed here.</p>;
  return (
    <div className="space-y-6">
      {sessions.map((s) => (
        <Panel key={s.id} title={`${s.agent} · ${when(s.created)}`} note={s.mode === "host" ? "Host runs the agent" : "Everyone runs their own"}>
          <h3 className="text-sm font-medium">People</h3>
          {s.members.length === 0 ? <p className="mt-2 text-sm text-faint">Nobody has joined.</p> : (
            <ul className="mt-2 divide-y divide-line">
              {s.members.map((m) => (
                <li key={m.uid} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="min-w-32 flex-1">{m.name}</span>
                  <span className="text-muted">joined {when(m.joined)}</span>
                  <form action={changeRole} className="flex items-center gap-2">
                    <input type="hidden" name="sid" value={s.id} /><input type="hidden" name="guest" value={m.uid} />
                    <select name="role" defaultValue={m.role} aria-label={`Role for ${m.name}`} className="rounded-ui border border-line bg-bg px-2 py-1.5">
                      <option value="editor">editor</option><option value="viewer">viewer</option>
                    </select>
                    <button className={btn}>Save</button>
                  </form>
                  <form action={removeGuestFromSession}>
                    <input type="hidden" name="sid" value={s.id} /><input type="hidden" name="guest" value={m.uid} />
                    <button className={dangerBtn}>Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-5 text-sm font-medium">Invite links</h3>
          {s.invites.length === 0 ? <p className="mt-2 text-sm text-faint">No invites made from the app yet.</p> : (
            <ul className="mt-2 divide-y divide-line">
              {s.invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-16">{i.role}</span>
                  <span className={i.state === "active" ? "text-ok" : "text-muted"}>{i.state}</span>
                  <span className="text-muted">{i.state === "active" ? "expires" : "made"} {when(i.state === "active" ? i.expires : i.created)} · used {i.uses}×</span>
                  <span className="flex-1" />
                  {i.state === "active" && (
                    <form action={revokeInviteLink}><input type="hidden" name="id" value={i.id} /><button className={dangerBtn}>Revoke</button></form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ))}
      <p className="text-sm text-muted">Removing someone, or changing their role, takes effect in a live session on their next action. A removed person can come back with a new invite.</p>
    </div>
  );
}

export default function Page() {
  return (
    <Shell>
      <h1 className="mb-10 display text-4xl md:text-5xl">Team</h1>
      <Suspense fallback={<p>Loading your sessions…</p>}><Teams /></Suspense>
    </Shell>
  );
}
