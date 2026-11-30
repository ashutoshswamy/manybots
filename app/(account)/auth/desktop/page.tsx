import { Suspense } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { issueCode } from "@/lib/devicecode";
import Handoff from "./handoff";
import { Wordmark } from "@/app/_landing/wordmark";

type Search = Promise<{ port?: string; state?: string; connected?: string }>;

// The desktop app passes the loopback port it is listening on and a secret `state`; both are checked before use.
const validPort = (p?: string) => (p && /^\d{4,5}$/.test(p) && +p >= 1024 && +p <= 65535 ? p : null);
const validState = (s?: string) => (s && /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : null);

async function Page_({ searchParams }: { searchParams: Search }) {
  const { userId } = await auth();
  if (!userId) return null; // proxy.ts already sent signed-out visitors to sign in
  const q = await searchParams;
  const user = await currentUser();
  const who = user?.fullName || user?.username || user?.primaryEmailAddress?.emailAddress || "you";

  // The app took the code and sent the browser back here: just wait for it to confirm. No new code.
  const connected = q.connected && /^[A-Za-z0-9_-]{6,64}$/.test(q.connected) ? q.connected : null;
  if (connected) return <Handoff code={connected} who={who} openHref="" alreadyConnected />;

  const code = await issueCode(userId);
  const port = validPort(q.port), state = validState(q.state);
  const openHref = port && state
    ? `http://127.0.0.1:${port}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`
    : `manybots://auth?code=${encodeURIComponent(code)}`; // opened by hand, or an app that is bundled
  return <Handoff code={code} who={who} openHref={openHref} alreadyConnected={false} />;
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-bg p-6 text-fg">
      <Wordmark className="text-2xl" />
      <Suspense fallback={<p>Signing you in…</p>}>
        <Page_ searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
