import type { Metadata } from "next";
import { Suspense } from "react";
import Transcript from "./transcript";

export const metadata: Metadata = {
  title: "Session transcript | manybots",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type WatchProps = { params: Promise<{ token: string }> };

async function Session({ params }: WatchProps) {
  const { token } = await params;
  return <Transcript token={token} />;
}

export default function Page(props: WatchProps) {
  return (
    <main className="mx-auto min-h-[100dvh] max-w-3xl px-5 py-10 sm:px-8">
      <h1 className="mb-6 text-3xl font-semibold">Session transcript</h1>
      <Suspense fallback={<p>Loading transcript…</p>}><Session {...props} /></Suspense>
    </main>
  );
}
