"use client";
import { useEffect, useState } from "react";

type Props = {
  code: string;
  who: string;
  openHref: string;         // where the button goes: the app's loopback port, or the manybots:// link
  alreadyConnected: boolean; // the app sent the browser back here after it took the code
};

export default function Handoff({ code, who, openHref, alreadyConnected }: Props) {
  const [done, setDone] = useState(false);
  const [clickedAt, setClickedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [copied, setCopied] = useState(false);

  // The page follows the app: poll until the code has been traded in.
  useEffect(() => {
    if (done) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/auth/status?code=${encodeURIComponent(code)}`, { cache: "no-store" });
        if (!stop && r.ok && (await r.json()).redeemed) setDone(true);
      } catch { /* offline for a moment: try again */ }
    };
    tick();
    const poll = setInterval(tick, 1500);
    const clock = setInterval(() => setNow(Date.now()), 500);
    return () => { stop = true; clearInterval(poll); clearInterval(clock); };
  }, [code, done]);

  if (done) {
    return (
      <div className="w-full max-w-md rounded-ui border border-line bg-surface p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Signed in on manybots</h1>
        <p className="mt-2 text-muted">{who}, you are connected. You can close this tab and go back to the app.</p>
        <a href="/stats" className="mt-6 block rounded-ui border border-line px-4 py-3 text-center font-medium transition-colors hover:bg-raised">
          See your stats
        </a>
      </div>
    );
  }

  const waitedLong = clickedAt > 0 && now - clickedAt > 4000;
  return (
    <div className="w-full max-w-md rounded-ui border border-line bg-surface p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{alreadyConnected ? "Finishing up" : "You are signed in"}</h1>
      <p className="mt-2 text-muted">
        {alreadyConnected ? "Waiting for manybots to confirm. This should take a moment." : `Signed in as ${who}. Send this sign-in to the manybots app.`}
      </p>
      {!alreadyConnected && (
        <a href={openHref} onClick={() => setClickedAt(Date.now())}
          className="mt-6 block rounded-ui bg-accent px-4 py-3 text-center font-medium text-on-accent transition-opacity hover:opacity-90 active:translate-y-px">
          Open manybots
        </a>
      )}
      <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted">
        <span className="size-2 animate-pulse rounded-full bg-accent" /> Waiting for the app
      </p>
      {waitedLong && (
        <p className="mt-3 rounded-ui bg-raised p-3 text-sm">
          The app has not answered. Check that manybots is open and waiting on its sign-in screen, then press the button again or paste the code below.
        </p>
      )}
      <div className="mt-6 border-t border-line pt-4">
        <p className="text-sm text-muted">Or paste this code into the app. It works once and expires in two minutes.</p>
        <div className="mt-2 flex gap-2">
          <code className="min-w-0 flex-1 select-all truncate rounded-ui bg-raised px-4 py-3 text-center font-mono text-lg tracking-wide">{code}</code>
          <button type="button" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}
            className="rounded-ui border border-line px-4 font-medium transition-colors hover:bg-raised">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
