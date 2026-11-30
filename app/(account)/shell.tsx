import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Wordmark } from "@/app/_landing/wordmark";

const links = [["/dashboard", "Overview"], ["/usage", "Usage"], ["/history", "History"], ["/team", "Team"], ["/settings", "Settings"]] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-bg text-fg">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <Wordmark />
          <nav aria-label="Account" className="flex min-w-0 items-center justify-center gap-1 overflow-x-auto text-sm [scrollbar-width:none]">
            {links.map(([href, label]) => <Link key={href} href={href} className="inline-flex h-9 shrink-0 items-center rounded-ui px-3 text-muted transition-colors hover:bg-surface hover:text-fg">{label}</Link>)}
          </nav>
          <div className="flex items-center gap-4">
            <Link href="/#download" className="hidden h-9 shrink-0 items-center text-sm text-muted transition-colors hover:text-fg md:inline-flex">Download</Link>
            <div className="flex h-9 w-9 items-center justify-center"><UserButton /></div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">{children}</main>
    </div>
  );
}

export const Panel = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => (
  <section className="rounded-ui border border-line bg-surface p-6">
    <h2 className="display text-xl">{title}</h2>
    {note && <p className="mt-2 max-w-[62ch] text-sm text-muted">{note}</p>}
    <div className="mt-5">{children}</div>
  </section>
);

export const btn = "rounded-ui border border-line bg-raised px-3 py-1.5 text-sm transition-colors hover:border-accent";
export const dangerBtn = "rounded-ui border border-danger px-3 py-1.5 text-sm text-danger transition-colors hover:bg-danger hover:text-bg";
export const when = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";
export const NoDb = () => <p className="rounded-ui border border-line p-6">The database is not configured yet. Set DATABASE_URL and run <code>npm run db:migrate</code>.</p>;
