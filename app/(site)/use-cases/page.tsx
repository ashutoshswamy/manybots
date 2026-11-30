import Link from "next/link";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { PageHead, wrap } from "@/app/_site/prose";
import { useCases } from "@/app/_site/use-cases";
import { pageMeta } from "@/lib/site";

const description = "How teams use one shared agent session for teaching, pair programming and incident response.";
export const metadata = pageMeta("Use cases", description, "/use-cases");

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage("Use cases", description, "/use-cases"), breadcrumbs([["Use cases", "/use-cases"]])]} />
      <PageHead eyebrow="Use cases" title="One agent session, three ways to use it." lead="Pick the closest fit. Each page says how to set it up, why it works, and where manybots is the wrong tool." />
      <div className={`${wrap} grid gap-6 pb-24 md:grid-cols-3`}>
        {useCases.map((u) => (
          <Link key={u.slug} href={`/use-cases/${u.slug}`} className="rounded-ui border border-line bg-surface p-6 transition-colors hover:border-accent">
            <h2 className="text-xl font-semibold">{u.name}</h2>
            <p className="mt-2 text-muted">{u.lead}</p>
            <span className="mt-4 inline-block text-sm font-medium text-fg">Read more →</span>
          </Link>
        ))}
      </div>
    </>
  );
}
