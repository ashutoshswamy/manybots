import { Suspense } from "react";
import { connection } from "next/server";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { PageHead, wrap } from "@/app/_site/prose";
import { checkHealth, type State } from "@/lib/health";
import { pageMeta } from "@/lib/site";

const description = "Live checks of the services a manybots session depends on.";
export const metadata = pageMeta("Status", description, "/status");

const label: Record<State, string> = { up: "Working", down: "Not responding", off: "Not set up here" };
const tone: Record<State, string> = { up: "bg-ok", down: "bg-danger", off: "bg-faint" };

async function Checks() {
  await connection(); // read live on every visit
  const { ok, checked, checks } = await checkHealth();
  return (
    <div className={`${wrap} pb-24`}>
      <p role="status" className={`rounded-ui border px-5 py-4 text-lg font-semibold ${ok ? "border-ok text-ok" : "border-danger text-danger"}`}>
        {ok ? "Everything that is set up is working." : "Something is not responding."}
      </p>
      <ul className="mt-6 divide-y divide-line rounded-ui border border-line bg-surface">
        {checks.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4">
            <span className={`size-2.5 shrink-0 rounded-full ${tone[c.state]}`} aria-hidden />
            <div className="min-w-48 flex-1"><div className="font-medium">{c.name}</div><div className="text-sm text-muted">{c.what}</div></div>
            <span className="text-sm">{label[c.state]}</span>
            {c.state === "up" && c.ms !== undefined && <span className="w-16 text-right text-sm tabular-nums text-muted">{c.ms} ms</span>}
          </li>
        ))}
      </ul>
      <p className="mt-6 max-w-[62ch] text-sm text-muted">Checked {checked.slice(0, 19).replace("T", " ")} UTC. These are live checks, not a record: this page does not keep a history of past incidents. Monitors can poll <code className="font-mono text-fg">/api/health</code>, which answers 503 when a check fails.</p>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage("Status", description, "/status"), breadcrumbs([["Status", "/status"]])]} />
      <PageHead eyebrow="Status" title="Is manybots working?" lead="The services a session depends on, checked when you load this page." />
      <Suspense fallback={<div className={`${wrap} pb-24`}><p>Checking…</p></div>}><Checks /></Suspense>
    </>
  );
}
