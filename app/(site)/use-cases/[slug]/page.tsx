import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { List, PageHead, Section } from "@/app/_site/prose";
import { bySlug, useCases } from "@/app/_site/use-cases";
import { pageMeta } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const generateStaticParams = () => useCases.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const u = bySlug((await params).slug);
  return u ? pageMeta(u.title, u.description, `/use-cases/${u.slug}`) : {};
}

export default async function Page({ params }: Props) {
  const u = bySlug((await params).slug);
  if (!u) notFound();
  const path = `/use-cases/${u.slug}`;
  return (
    <>
      <JsonLd data={[webPage(u.title, u.description, path), breadcrumbs([["Use cases", "/use-cases"], [u.name, path]])]} />
      <PageHead eyebrow={`Use cases · ${u.name}`} title={u.title} lead={u.lead} />
      <Section title="How it runs"><ol className="list-decimal space-y-2 pl-5 marker:text-faint">{u.setup.map((s) => <li key={s}>{s}</li>)}</ol></Section>
      <Section title="Why it fits"><List items={u.why} /></Section>
      <Section title="Where it falls short"><List items={u.limits} /></Section>
      <Section title="Keep reading">
        <List items={[
          ...u.next.map((s) => { const o = bySlug(s)!; return <Link key={s} href={`/use-cases/${s}`}>{o.name}</Link>; }),
          <Link key="sec" href="/security#leaves">What leaves your computer</Link>,
          <Link key="cmp" href="/compare">Compared with screen share and pair tools</Link>,
          <Link key="dl" href="/#download">Download manybots</Link>,
        ]} />
      </Section>
    </>
  );
}
