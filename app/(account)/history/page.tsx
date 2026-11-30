import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { sessionHistory } from "@/lib/account";
import { dbEnabled } from "@/lib/db";
import { NoDb, Shell, when } from "../shell";

async function List() {
  const { userId } = await auth();
  if (!userId) return null;
  if (!dbEnabled()) return <NoDb />;
  const rows = await sessionHistory(userId);
  if (!rows.length) return <p className="text-muted">No sessions yet. Start one in the app and it shows up here.</p>;
  return (
    <ul className="divide-y divide-line rounded-ui border border-line bg-surface">
      {rows.map((s) => (
        <li key={s.id}>
          <Link href={`/history/${s.id}`} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-5 py-4 transition-colors hover:bg-raised">
            <span className="font-medium">{s.agent}</span>
            <span className="text-sm text-muted">{when(s.created)}</span>
            <span className="text-sm text-muted">{s.role === "owner" ? "You started it" : `${s.owner} started it, you were ${s.role}`}</span>
            <span className="flex-1" />
            <span className="text-sm tabular-nums text-muted">{s.prompts} prompts{s.events ? "" : ", no chat saved"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Page() {
  return (
    <Shell>
      <h1 className="mb-10 display text-4xl md:text-5xl">History</h1>
      <Suspense fallback={<p>Loading sessions…</p>}><List /></Suspense>
    </Shell>
  );
}
