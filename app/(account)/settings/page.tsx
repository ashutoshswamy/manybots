import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { userDevices } from "@/lib/account";
import { dbEnabled } from "@/lib/db";
import { deleteMyData, signOutDevice, signOutEverywhere } from "../actions";
import { NoDb, Panel, Shell, btn, dangerBtn, when } from "../shell";

async function Settings() {
  const { userId } = await auth();
  if (!userId) return null;
  if (!dbEnabled()) return <NoDb />;
  const devices = await userDevices(userId);
  const active = devices.filter((d) => !d.revoked);
  return (
    <div className="space-y-6">
      <Panel title="Computers signed in" note="Each computer where you signed in to the app. Signing one out stops it starting or joining sessions; it has to sign in again.">
        {devices.length === 0 ? <p className="text-sm text-faint">No computers yet. Sign in from the app and it shows up here.</p> : (
          <ul className="divide-y divide-line">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="min-w-40 flex-1">{d.label}</span>
                <span className="text-muted">signed in {when(d.created)} · last used {when(d.lastSeen)}</span>
                {d.revoked ? <span className="text-muted">signed out</span> : (
                  <form action={signOutDevice}><input type="hidden" name="id" value={d.id} /><button className={btn}>Sign out</button></form>
                )}
              </li>
            ))}
          </ul>
        )}
        {active.length > 0 && (
          <form action={signOutEverywhere} className="mt-4"><button className={dangerBtn}>Sign out of the app everywhere</button></form>
        )}
      </Panel>
      <Panel title="Your data" note="Prompts, usage, devices, limits and chats of sessions you started.">
        <a href="/api/account/export" download className={`${btn} inline-block`}>Download everything as JSON</a>
      </Panel>
      <Panel title="Delete your data" note="Removes your usage, devices and limits, and deletes every session you started along with its chat and its members. Other people's sessions keep their own chats. Your sign-in itself is managed from the account menu, top right.">
        <form action={deleteMyData} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">Type delete to confirm
            <input name="confirm" autoComplete="off" required pattern="[Dd][Ee][Ll][Ee][Tt][Ee]" className="rounded-ui border border-line bg-bg px-3 py-1.5" />
          </label>
          <button className={dangerBtn}>Delete my data</button>
        </form>
      </Panel>
    </div>
  );
}

export default function Page() {
  return (
    <Shell>
      <h1 className="mb-10 display text-4xl md:text-5xl">Settings</h1>
      <Suspense fallback={<p>Loading…</p>}><Settings /></Suspense>
    </Shell>
  );
}
