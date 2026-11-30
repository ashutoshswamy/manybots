import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { openInvite, watchLink } from "@/lib/account";
import { getMeta } from "@/lib/session";
import { Wordmark } from "@/app/_landing/wordmark";

export const metadata: Metadata = {
  title: "Join a session | manybots",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ token: string }> };

const card = "mx-auto max-w-md rounded-ui border border-line bg-surface p-6";
const primary = "inline-block rounded-ui bg-accent px-4 py-2 font-medium text-on-accent";

async function Invitation({ params }: Props) {
  const { token } = await params;
  const inv = await openInvite(token);
  if (!inv) {
    return <div className={card}><h1 className="text-xl font-semibold">This link no longer works</h1><p className="mt-2 text-muted">It has expired or the host revoked it. Ask them for a new one.</p></div>;
  }
  const meta = await getMeta(inv.sid);
  if (!meta.agent) return <div className={card}><h1 className="text-xl font-semibold">This session has ended</h1><p className="mt-2 text-muted">Ask the host to start a new one.</p></div>;
  // A read-only view is inside what any invite allows, so it needs no sign-in. It only exists once something was recorded.
  const watch = await watchLink(inv.sid); // read-only is inside what any invite allows, so it needs no sign-in
  return (
    <div className={card}>
      <h1 className="text-xl font-semibold">You are invited to a {meta.agent} session</h1>
      <p className="mt-2 text-muted">You would join as {inv.role === "editor" ? "an editor: you can send prompts" : "a viewer: you can follow along"}.</p>
      <p className="mt-6"><a href={`manybots://join/${token}`} className={primary}>Open in manybots</a></p>
      <p className="mt-3 text-sm text-muted">Nothing happened? <Link href="/#download" className="underline">Get the app</Link>, then open this page again. Or paste <code className="break-all">manybots://join/{token}</code> into the app.</p>
      {watch && <p className="mt-6 border-t border-line pt-4 text-sm"><a href={watch} className="underline">Just watch, read-only</a></p>}
    </div>
  );
}

export default function Page(props: Props) {
  return (
    <main className="min-h-[100dvh] bg-bg px-6 py-12 text-fg">
      <div className="mb-10 flex justify-center"><Wordmark /></div>
      <Suspense fallback={<p className="text-center">Checking the link…</p>}><Invitation {...props} /></Suspense>
    </main>
  );
}
