import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import ChatLog from "@/app/_chat/chat-log";
import { sessionChat } from "@/lib/account";
import { append, type Entry } from "@/lib/chat";
import { dbEnabled } from "@/lib/db";
import { NoDb, Shell, when } from "../../shell";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ after?: string }> };

async function Chat({ params, searchParams }: Props) {
  const [{ id }, { after }, { userId }] = await Promise.all([params, searchParams, auth()]);
  if (!userId) return null;
  if (!dbEnabled()) return <NoDb />;
  const from = Number(after);
  const chat = await sessionChat(userId, id, Number.isSafeInteger(from) && from > 0 ? from : 0);
  if (!chat) notFound(); // not a member, or no such session: same answer, so ids can't be probed
  const entries = append([], chat.events as Entry[]);
  return (
    <>
      <p className="mb-6 text-sm text-muted">{chat.agent} · {when(chat.created)} · you were {chat.role}</p>
      {entries.length ? <ChatLog entries={entries} /> : <p className="text-muted">{from ? "That is the end of the chat." : "No chat was saved for this session."}</p>}
      {chat.events.length === 250 && (
        <Link href={`/history/${id}?after=${chat.events.at(-1)!.seq}`} className="mt-6 inline-block text-sm underline">Keep reading</Link>
      )}
    </>
  );
}

export default function Page(props: Props) {
  return (
    <Shell>
      <Link href="/history" className="text-sm text-muted hover:text-fg">← All sessions</Link>
      <h1 className="mb-2 mt-3 display text-4xl md:text-5xl">Session chat</h1>
      <Suspense fallback={<p>Loading chat…</p>}><Chat {...props} /></Suspense>
    </Shell>
  );
}
