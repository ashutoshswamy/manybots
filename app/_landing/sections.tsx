import Link from "next/link";
import { ArrowDownTrayIcon, BoltIcon, ChartBarIcon, ClockIcon, LockClosedIcon, SwatchIcon } from "@heroicons/react/24/outline";
import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { Wordmark } from "./wordmark";
import { ActivityPreview, MiniChart, RecentPreview, SessionPreview, ToolsPreview, UsagePreview } from "./visuals";
import AccessDial from "./access-dial";
import HowStage from "./how-stage";
import { ChatPanel, SharePanel, StartPanel } from "./how-panels";
import ThemeGallery from "./theme-gallery";
import { DownloadCard } from "./download";
import ThemeToggle from "./theme-toggle";
import MobileMenu from "./mobile-menu";
import FaqList from "./faq-list";
import FooterWord from "./footer-word";
import InstallFlow from "./install-flow";
import { logos, testimonials } from "./proof";

export const wrap = "mx-auto w-full max-w-[1200px] px-5 md:px-8 min-[1800px]:max-w-[1400px] min-[2400px]:max-w-[1600px]";
export const h2 = "display text-[clamp(2rem,4.2vw,3.25rem)]";
export const lead = "mt-4 max-w-[52ch] text-lg text-muted";
const section = "py-24 md:py-32";
const primaryBtn = "magnet inline-flex h-12 items-center rounded-ui bg-accent px-6 font-semibold text-on-accent transition-[transform,opacity] hover:opacity-90 active:translate-y-px";
const quietBtn = "inline-flex h-12 items-center rounded-ui border border-line px-6 font-medium transition-colors hover:bg-surface";

/** Clerk sets __client_uat to a non-zero timestamp while signed in. Reading it keeps the marketing page free of Clerk. */
async function Account() {
  const uat = (await cookies()).get("__client_uat")?.value;
  const signedIn = !!uat && uat !== "0";
  return signedIn
    ? <Link href="/dashboard" className="text-sm font-medium text-fg transition-colors hover:text-accent">Dashboard</Link>
    : <Link href="/sign-in" className="hidden text-sm text-muted transition-colors hover:text-fg sm:inline">Sign in</Link>;
}

const navLink = "hidden text-sm text-muted transition-colors hover:text-fg md:inline";

export function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <nav className={`${wrap} flex h-16 items-center gap-3 sm:gap-6`}>
        <Wordmark />
        <span className="flex-1" />
        <Link href="/#features" className={navLink}>Features</Link>
        <Link href="/security" className={navLink}>Security</Link>
        <Link href="/#faq" className={navLink}>Questions</Link>
        <ThemeToggle />
        <Suspense fallback={<span className="w-16" />}><Account /></Suspense>
        <Link href="/#download" className="inline-flex h-9 shrink-0 items-center rounded-ui bg-accent px-3 text-sm font-semibold sm:px-4 text-on-accent transition-[transform,opacity] hover:opacity-90 active:translate-y-px"><ArrowDownTrayIcon className="mr-2 hidden size-4 sm:block" aria-hidden />Download</Link>
        <MobileMenu />
      </nav>
    </header>
  );
}

export function Hero() {
  return (
    <section data-m="hero" className={`${wrap} grid items-center gap-12 pb-16 pt-10 lg:grid-cols-12 lg:gap-10 lg:pb-14 lg:pt-12`}>
      <div className="lg:col-span-5">
        <h1 className="display text-[clamp(2.5rem,4vw,3.4rem)]">
          <span className="echo block pb-1" data-hero="line" data-text="One agent.">One agent.</span>
          <span className="block" data-hero="line">Up to six people.</span>
        </h1>
        <div data-hero="copy">
          <p className="mt-7 max-w-[40ch] text-lg text-muted">Share a live Claude Code, Codex or Antigravity session. Everyone watches, prompts and tags each other in one chat.</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link href="/#download" className={primaryBtn}><ArrowDownTrayIcon className="mr-2 size-4" aria-hidden />Download</Link>
            <Link href="/#how" className={quietBtn}>See how it works</Link>
          </div>
        </div>
      </div>
      <div data-hero="card" className="min-w-0 lg:col-span-7 lg:-mr-4 xl:-mr-10"><SessionPreview /></div>
    </section>
  );
}

export function How() {
  const steps = [
    { title: "Start a session", body: "Pick Claude Code, Codex or Antigravity, choose a folder, and create the session." },
    { title: "Send the link", body: "Choose edit or watch-only and when it expires. Up to five guests can join." },
    { title: "Work in one chat", body: "Everyone sees each prompt and each tool call as it happens." },
  ];
  return (
    <section id="how" className={`${wrap} scroll-mt-20 ${section}`}>
      <h2 className={`${h2} reveal mb-14 max-w-[14ch]`}>Start, share, work together.</h2>
      <HowStage steps={steps} panels={[<div key="s" className="[zoom:0.78]"><StartPanel /></div>, <SharePanel key="h" />, <ChatPanel key="c" />]} />
    </section>
  );
}

export function Modes() {
  return (
    <section id="features" className="scroll-mt-20 border-y border-line bg-surface">
      <div className={`${wrap} ${section}`}>
        <div className="reveal">
          <h2 className={`${h2} max-w-[16ch]`}>Two ways to run the agent.</h2>
          <p className={lead}>Choose per session. It decides whose computer and whose plan do the work.</p>
        </div>
        <div className="reveal mt-16 grid border-t border-line lg:grid-cols-12">
          <div className="py-10 lg:col-span-7 lg:pr-14">
            <h3 className="display text-3xl md:text-4xl">Host runs it</h3>
            <p className="mt-4 max-w-[46ch] text-muted">Every prompt runs on your computer, on your plan, in your folder. Guests install nothing. They open a link, sign in and join.</p>
            <p className="mt-6 text-sm font-medium text-accent">Best for pairing, reviews and demos.</p>
          </div>
          <div className="border-t border-line py-10 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-14">
            <h3 className="display text-3xl md:text-4xl">Everyone runs their own</h3>
            <p className="mt-4 text-muted">Each person&apos;s prompts run on their own computer and plan. Everyone needs their agent set up, and files stay local.</p>
            <p className="mt-6 text-sm font-medium text-accent">Best for a team that shares a chat, not a machine.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Watch() {
  const points: [string, string][] = [
    ["Tool calls, live", "Each one is a card that finishes with a check or a cross. Open it to read the diff or the command output."],
    ["Every changed file", "After each run a card lists what was created, changed or deleted in the folder, whichever agent made the change."],
    ["Talk without prompting", "Start a message with @name and it goes to that person. Only messages without one reach the agent."],
  ];
  return (
    <section className={`${wrap} ${section}`}>
      <div data-m="watch">
      <h2 className={`${h2} max-w-[18ch]`}>See every step the agent takes.</h2>
      <div className="mt-14 grid items-start gap-12 lg:grid-cols-12">
        <div className="lg:col-span-8"><ActivityPreview /></div>
        <dl className="space-y-9 lg:col-span-4 lg:pt-6">
          {points.map(([t, d], i) => (
            <div key={t} data-point={i} className="border-l-2 border-accent pl-5"><dt className="font-semibold">{t}</dt><dd className="mt-1.5 text-muted">{d}</dd></div>
          ))}
        </dl>
      </div>
      </div>
    </section>
  );
}

export function Access() {
  return (
    <section className="border-y border-line bg-surface">
      <div className={`${wrap} ${section}`}>
        <div className="reveal max-w-[60ch]">
          <h2 className={h2}>You decide how far it can go.</h2>
          <p className={lead}>Anyone with an edit link can prompt, so the person whose computer runs the agent sets the limit. Guests cannot change it.</p>
        </div>
        <div className="reveal mt-14"><AccessDial /></div>
      </div>
    </section>
  );
}

const workspace: [string, string][] = [
  ["Terminal tabs", "Real shells in the window, as many tabs as you like. Every code block in the chat has a Run button that types it into your shell."],
  ["Files and an editor", "A file tree for the working folder, and an editor to open, change and save a file without leaving the app."],
  ["Git", "Branch, changed files, commit and push, from the toolbar."],
  ["Undo", "Reject one changed file, or undo the whole last run, and the text goes back as it was."],
  ["Tabs, split view, and your team", "Keep several sessions open as tabs, or put two side by side. Starting a new one offers to carry your teammates over, and they are added automatically."],
  ["Search and saved prompts", "Search across your past chats, and keep the prompts you reuse."],
  ["Browser", "A built-in browser with tabs and bookmarks. Send the page you are on, or a screenshot, to the agent. macOS only for now."],
  ["Voice input", "Dictate a prompt instead of typing it. macOS only for now."],
  ["Command palette and updates", "Ctrl or Cmd+K reaches everything above. The app checks for a newer build and offers a restart."],
];

export function Workspace() {
  return (
    <section className="border-t border-line">
      <div className={`${wrap} ${section}`}>
        <div className="reveal max-w-[60ch]">
          <h2 className={h2}>The work happens in the window.</h2>
          <p className={lead}>A terminal, your files and git sit next to the chat, so you do not switch apps to run what the agent suggests.</p>
        </div>
        <dl className="reveal mt-14 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {workspace.map(([t, d]) => (
            <div key={t} className="border-l-2 border-accent pl-5"><dt className="font-semibold">{t}</dt><dd className="mt-1.5 text-muted">{d}</dd></div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function Panels() {
  return (
    <section className={`${wrap} ${section}`}>
      <div className="grid gap-16 lg:grid-cols-2 lg:gap-12">
        <div className="reveal flex flex-col">
          <h2 className="display text-3xl md:text-4xl">Every skill, command and plugin.</h2>
          <p className="mt-4 max-w-[46ch] text-muted">Type / for a picker, or open the panel to browse commands, tools, plugins and connected services. In a host session you see what the host&apos;s agent has.</p>
          <div className="mt-8 flex-1"><ToolsPreview /></div>
        </div>
        <div className="reveal flex flex-col lg:mt-24">
          <h2 className="display text-3xl md:text-4xl">Usage you can read.</h2>
          <p className="mt-4 max-w-[46ch] text-muted">Plan windows, tokens, time and cost for the session, split by person. Your own Usage tab reads each agent&apos;s logs on your computer, so it counts everything you ran, in manybots or not.</p>
          <div className="mt-8 flex-1"><UsagePreview /></div>
        </div>
      </div>
    </section>
  );
}

function Cell({ className = "", title, icon: Icon, children }: { className?: string; title: string; icon: typeof SwatchIcon; children: ReactNode }) {
  return (
    <div className={`reveal rounded-ui p-6 md:p-8 ${className}`}>
      <Icon className="mb-4 size-6" aria-hidden />
      <h3 className="display text-2xl">{title}</h3>
      {children}
    </div>
  );
}

export function More() {
  return (
    <section className="border-t border-line bg-surface">
      <div className={`${wrap} ${section}`}>
        <h2 className={h2}>And the rest.</h2>
        <div className="mt-14 grid gap-4 md:grid-cols-6">
          <Cell icon={SwatchIcon} title="Four themes, each in dark and light" className="border border-line bg-bg text-fg md:col-span-4 [&>svg]:text-accent">
            <p className="mb-6 mt-3 text-muted">manybots is ours, and there is one for each agent. They follow your system, or you pick one.</p>
            <ThemeGallery />
          </Cell>
          <Cell icon={BoltIcon} title="Native, not a browser" className="flex flex-col justify-end bg-accent text-on-accent md:col-span-2">
            <p className="mt-3 opacity-90">A Rust app drawn on the GPU. It opens fast and stays light next to your editor.</p>
          </Cell>
          <Cell icon={ClockIcon} title="Pick up where you left off" className="border border-line bg-bg md:col-span-2 [&>svg]:text-accent">
            <p className="mb-5 mt-3 text-muted">Reopen a session while it is still live. Your list of sessions stays on your computer.</p>
            <RecentPreview />
          </Cell>
          <Cell icon={ChartBarIcon} title="Your stats, on the web" className="border border-line bg-bg md:col-span-2 [&>svg]:text-accent">
            <p className="mb-5 mt-3 text-muted">Prompts, tokens, tools and sessions over the last 30 days. Only you can see yours.</p>
            <MiniChart />
          </Cell>
          <Cell icon={LockClosedIcon} title="Private by design" className="bg-raised md:col-span-2 [&>svg]:text-accent">
            <p className="mt-3 text-muted">A session lives on the relay for 24 hours and the relay never runs your agent. <Link href="/security" className="font-medium text-fg underline">See exactly what leaves your computer.</Link></p>
          </Cell>
        </div>
      </div>
    </section>
  );
}

export function Download() {
  return (
    <section id="download" className={`${wrap} scroll-mt-20 ${section}`}>
      <div className="grid gap-14 lg:grid-cols-12">
        <div className="reveal lg:col-span-5">
          <h2 className={h2}>Download manybots.</h2>
          <p className={lead}>You need Claude Code, Codex or Antigravity, installed and signed in. manybots uses the ones already on your computer and your own subscription.</p>
          <div className="mt-8"><DownloadCard /></div>
        </div>
        <div className="reveal lg:col-span-6 lg:col-start-7">
          <InstallFlow />
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-line bg-surface">
      <div className={`${wrap} ${section}`}>
        <div className="reveal max-w-[60ch]">
          <h2 className={h2}>Questions.</h2>
          <p className={lead}>Short answers about what runs where. The <Link href="/security" className="font-medium text-fg underline">security page</Link> has the long ones.</p>
        </div>
        <div className="reveal mt-14"><FaqList /></div>
      </div>
    </section>
  );
}

const footerLink = "text-sm text-muted transition-colors hover:text-fg";

export function Footer() {
  const cols: [string, [string, string][]][] = [
    ["Product", [["/#download", "Download"], ["/security", "Security and privacy"], ["/status", "Status"]]],
    ["Legal", [["/privacy", "Privacy policy"], ["/terms", "Terms of service"]]],
    ["Learn", [["/compare", "Compare"], ["/use-cases", "Use cases"], ["/#faq", "Questions"]]],
    ["Account", [["/dashboard", "Your stats"], ["/sign-in", "Sign in"]]],
  ];
  return (
    <footer className="overflow-hidden border-t border-line">
      <div className={`${wrap} grid gap-10 pt-14 md:grid-cols-12`}>
        <div className="md:col-span-5"><Wordmark /><p className="mt-4 max-w-[34ch] text-sm text-muted">One live agent session, shared with up to six people.</p></div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-7">
          {cols.map(([h, links]) => (
            <div key={h}>
              <h2 className="font-sans text-sm font-semibold">{h}</h2>
              <ul className="mt-4 space-y-3">{links.map(([href, label]) => <li key={label}><Link href={href} className={footerLink}>{label}</Link></li>)}</ul>
            </div>
          ))}
        </div>
      </div>
      <FooterWord />
    </footer>
  );
}

/** Quotes and logos from real people and companies. Shows nothing until proof.ts has some. */
export function Proof() {
  if (!testimonials.length && !logos.length) return null;
  return (
    <section className={`${wrap} py-16 md:py-20`}>
      {testimonials.length > 0 && (
        <div className="grid gap-6 md:grid-cols-3">
          {testimonials.map((t) => (
            <figure key={t.name + t.quote} className="rounded-ui border border-line bg-surface p-6">
              <blockquote className="text-fg">&ldquo;{t.quote}&rdquo;</blockquote>
              <figcaption className="mt-4 text-sm text-muted"><span className="font-semibold text-fg">{t.name}</span>, {t.role}{t.company ? `, ${t.company}` : ""}</figcaption>
            </figure>
          ))}
        </div>
      )}
      {logos.length > 0 && (
        <ul className={`${testimonials.length ? "mt-12" : ""} flex flex-wrap items-center justify-center gap-x-12 gap-y-6`} aria-label="Teams using manybots">
          {logos.map((l) => {
            // eslint-disable-next-line @next/next/no-img-element -- fixed-height brand marks, served as-is from public/logos
            const img = <img src={l.src} alt={l.name} height={28} className="h-7 w-auto opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0" />;
            return <li key={l.name}>{l.href ? <a href={l.href} rel="noopener">{img}</a> : img}</li>;
          })}
        </ul>
      )}
    </section>
  );
}
