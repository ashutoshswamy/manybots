"use client";

import { useEffect, useState } from "react";
import ChatLog from "@/app/_chat/chat-log";
import { append, type Entry } from "@/lib/chat";

export default function Transcript({ token }: { token: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState("Loading transcript…");
  const [typing, setTyping] = useState<string[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    const viewer = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    let after = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch(`/api/watch/${encodeURIComponent(token)}?after=${after}`, { signal: abort.signal, headers: { "x-watch-id": viewer } });
        if (response.status === 410) { setStatus("Link invalid or expired"); return; }
        if (!response.ok) throw new Error();
        const { events, live, typing } = await response.json() as { events: Entry[]; live: boolean; typing: string[] };
        if (abort.signal.aborted) return;
        if (events.length) {
          after = events.at(-1)!.seq;
          setEntries((current) => append(current, events));
        }
        setTyping(typing);
        setStatus(live ? "Live · Read only" : "Replay · Read only");
        if (live || events.length === 250) timer = setTimeout(poll, events.length === 250 ? 0 : 2000);
      } catch {
        if (abort.signal.aborted) return;
        setStatus("Reconnecting…");
        timer = setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [token]);

  return (
    <>
      <p role="status" className="mb-5 text-sm">{status}{typing.length > 0 && ` · ${typing.join(", ")} typing…`}</p>
      <ChatLog entries={entries} />
    </>
  );
}
