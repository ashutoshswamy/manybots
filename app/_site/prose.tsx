import type { ReactNode } from "react";

export const wrap = "mx-auto w-full max-w-[1200px] px-5 md:px-8";

export function PageHead({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: string }) {
  return (
    <header data-m="pagehead" className={`${wrap} pb-14 pt-16 md:pb-20 md:pt-24`}>
      <p className="text-sm font-medium text-accent">{eyebrow}</p>
      <h1 className="display mt-5 max-w-[20ch] text-[clamp(2.4rem,5.6vw,4.4rem)]">{title}</h1>
      <p className="mt-7 max-w-[58ch] text-lg text-muted md:text-xl">{lead}</p>
    </header>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className={`${wrap} scroll-mt-20`}>
      <div className="reveal grid gap-8 border-t border-line py-12 md:py-16 lg:grid-cols-12">
        <h2 className="display text-[clamp(1.5rem,2.6vw,2rem)] lg:col-span-4"><span className="lg:sticky lg:top-24 lg:block">{title}</span></h2>
        <div className="space-y-5 text-[1.0625rem] leading-relaxed text-muted lg:col-span-8 [&_a]:text-fg [&_a]:underline [&_a]:decoration-accent [&_a]:underline-offset-4 [&_strong]:font-semibold [&_strong]:text-fg">{children}</div>
      </div>
    </section>
  );
}

export const List = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc space-y-2 pl-5 marker:text-faint">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

/** A table that scrolls sideways on a phone instead of squeezing its columns. */
export function Table({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-ui border border-line">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface text-fg"><tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => j === 0
              ? <th key={j} scope="row" className="px-4 py-3 align-top font-medium text-fg">{c}</th>
              : <td key={j} className="px-4 py-3 align-top">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
