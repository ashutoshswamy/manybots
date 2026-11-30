// The app's own interface, redrawn in HTML from desktop/src/main.rs: same sizes, spacing, radii, labels and states.
// Every colour is one of the theme tokens, so it follows the site's theme exactly as the app follows its own.
// Content is example data. These are not screenshots.
import type { CSSProperties, ReactNode } from "react";
import {
  AdjustmentsHorizontalIcon, ArrowLeftIcon, ChartBarIcon, CodeBracketSquareIcon, CommandLineIcon, CpuChipIcon, FolderOpenIcon,
  GlobeAltIcon, PaperAirplaneIcon, PaperClipIcon, StopIcon, SwatchIcon,
} from "@heroicons/react/24/outline";

export type Agent = "claude" | "codex" | "antigravity";
type Attrs = Record<string, string>;

const BRAND: Record<Agent, string> = { claude: "#d97757", antigravity: "#3186ff", codex: "var(--text)" };

/** An agent's logo in its brand colour. OpenAI's mark follows the text colour, as in the app. */
export function AgentLogo({ agent, size = 16 }: { agent: Agent; size?: number }) {
  const mask = `url(/agents/${agent}.svg)`;
  return <span aria-hidden className="inline-block shrink-0" style={{ width: size, height: size, backgroundColor: BRAND[agent], maskImage: mask, WebkitMaskImage: mask, maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskPosition: "center", WebkitMaskPosition: "center" }} />;
}

// A person's colour is a hash of their name, picked from accent, ok and warn. Same fold as the app: h * 31 + byte, over 64 bits.
const FACES = ["var(--accent)", "var(--ok)", "var(--warn)"];
export function faceColor(name: string) {
  let h = BigInt(0);
  for (const b of new TextEncoder().encode(name)) h = BigInt.asUintN(64, h * BigInt(31) + BigInt(b));
  return FACES[Number(h % BigInt(3))];
}

/** Profile image, agent logo, or coloured initial. */
export function Face({ who, agent }: { who: string; agent?: Agent }) {
  if (agent) return <span className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface"><AgentLogo agent={agent} /></span>;
  return <span className="grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold text-bg" style={{ background: faceColor(who) }}>{who[0].toUpperCase()}</span>;
}

type Icon = typeof FolderOpenIcon;
const ic = "size-4 shrink-0";

/** Borderless toolbar button. */
export const Ghost = ({ icon: I, children, className = "", style }: { icon?: Icon; children?: ReactNode; className?: string; style?: CSSProperties }) => (
  <span style={style} className={`inline-flex h-[30px] flex-none items-center gap-2 truncate whitespace-nowrap rounded-ui px-2 text-[13px] text-muted ${className}`}>{I && <I className={ic} aria-hidden />}{children}</span>
);

export const Quiet = ({ icon: I, children, tall = false, className = "", data }: { icon?: Icon; children?: ReactNode; tall?: boolean; className?: string; data?: Attrs }) => (
  <span {...data} className={`inline-flex flex-none items-center gap-2 whitespace-nowrap rounded-ui border border-line px-3 text-[13px] text-fg ${tall ? "h-9" : "h-[30px]"} ${className}`}>{I && <I className={ic} aria-hidden />}{children}</span>
);

export const Primary = ({ icon: I, children, short = false, className = "", data }: { icon?: Icon; children: ReactNode; short?: boolean; className?: string; data?: Attrs }) => (
  <span {...data} className={`inline-flex flex-none items-center justify-center gap-2 whitespace-nowrap rounded-ui bg-accent px-4 font-semibold text-on-accent ${short ? "h-[30px]" : "h-[34px]"} ${className}`}>{I && <I className={ic} aria-hidden />}{children}</span>
);

/** One frame, the active segment lifts. */
export function Segment({ options, active }: { options: string[]; active: string }) {
  return (
    <div className="flex max-w-full flex-wrap rounded-ui border border-line bg-surface p-[3px]">
      {options.map((o) => (
        <span key={o} className={`flex h-7 items-center gap-2 rounded-[5px] px-3 text-[13px] ${o === active ? "bg-raised font-medium text-fg" : "text-muted"}`}>{o}</span>
      ))}
    </div>
  );
}

export const Label = ({ children }: { children: ReactNode }) => <div className="text-[12px] font-medium text-muted">{children}</div>;

// ---- the conversation -------------------------------------------------------------------------------

export const Note = ({ children, data }: { children: ReactNode; data?: Attrs }) => <div {...data} className="flex w-full justify-center py-1 text-[12px] text-faint">{children}</div>;

/** A prompt, or the agent's reply. */
export function MsgRow({ who, agent, mine = false, children, data, className = "" }: { who: string; agent?: Agent; mine?: boolean; children: ReactNode; data?: Attrs; className?: string }) {
  return (
    <div {...data} className={`flex gap-3 py-2 ${mine ? "border-l-2 border-accent pl-2" : ""} ${className}`}>
      <Face who={who} agent={agent} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className={`text-[12px] font-medium ${agent ? "text-accent" : "text-muted"}`}>{who}</div>
        <div className="min-w-0 text-fg">{children}</div>
      </div>
    </div>
  );
}

/** Person to person. A message that tags me gets the accent edge. */
export function ChatRow({ who, mine = false, children, data, className = "" }: { who: string; mine?: boolean; children: ReactNode; data?: Attrs; className?: string }) {
  return (
    <div {...data} className={`flex gap-3 rounded-ui bg-surface px-2 py-2 ${mine ? "border-l-2 border-accent" : ""} ${className}`}>
      <Face who={who} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="text-[12px] font-medium text-muted">{who}</div>
        <div className="min-w-0 text-fg">{children}</div>
      </div>
    </div>
  );
}

export const Mention = ({ children, mine = false }: { children: ReactNode; mine?: boolean }) => <span className={`text-accent ${mine ? "font-bold" : "font-medium"}`}>{children}</span>;

export function DiffBlock({ lines, data, className = "" }: { lines: string[]; data?: Attrs; className?: string }) {
  return (
    <div {...data} className={`ml-10 flex flex-col rounded-ui border border-line bg-surface px-3 py-2 font-mono text-[12px] ${className}`}>
      {lines.map((l, i) => <div key={i} className={`w-full whitespace-pre ${l.startsWith("+ ") ? "bg-add text-ok" : l.startsWith("- ") ? "bg-del text-danger" : "text-muted"}`}>{l}</div>)}
    </div>
  );
}

export function ToolRow({ name, summary, state = "ok", diff, open = false, data, diffData }: { name: string; summary: string; state?: "ok" | "running" | "error"; diff?: string[]; open?: boolean; data?: Attrs; diffData?: Attrs }) {
  return (
    <div {...data} className="flex flex-col">
      <div className="flex items-center gap-2 rounded-ui py-1 pl-10">
        <span className="relative flex h-3.5 w-[14px] items-center justify-center text-[12px]">
          <span data-state-dot className={`absolute size-[7px] rounded-full bg-accent ${state === "running" ? "animate-pulse" : "opacity-0"}`} />
          <span data-state-ok className={`${state === "ok" ? "" : "opacity-0"} text-ok`}>✓</span>
        </span>
        <span className="rounded-[6px] bg-raised px-2 py-0.5 text-[11px] font-medium text-muted">{name}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg">{summary}</span>
        {diff && <span data-toggle className="pr-2 text-[11px] text-faint">{open ? "hide" : "show"}</span>}
      </div>
      {diff && <div data-collapse {...diffData} className={open ? "" : "hidden"}><DiffBlock lines={diff} /></div>}
    </div>
  );
}

export type FileEntry = { kind: "A" | "M" | "D"; path: string; diff: string[]; review?: boolean };

/** What a run changed. Keep and Reject appear on the machine that ran it; a teammate's cursor shows as a marker under the line. */
export function FilesCard({ files, data, keepData }: { files: FileEntry[]; data?: Attrs; keepData?: Attrs }) {
  const tone = { A: "text-ok", D: "text-danger", M: "text-warn" } as const;
  return (
    <div {...data} className="my-1 ml-10 flex flex-none flex-col rounded-ui border border-line bg-surface">
      <div className="border-b border-line px-3 py-2 text-[12px] font-medium text-muted">{files.length} file{files.length === 1 ? "" : "s"} changed</div>
      {files.map((f, i) => {
        const adds = f.diff.filter((l) => l.startsWith("+ ")).length, dels = f.diff.filter((l) => l.startsWith("- ")).length;
        return (
          <div key={f.path} className={`flex flex-none flex-col ${i ? "border-t border-line" : ""}`}>
            <div className="flex items-center gap-3 px-3 py-1.5">
              <span className={`w-3 font-mono text-[12px] font-bold ${tone[f.kind]}`}>{f.kind}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg">{f.path}</span>
              {adds + dels > 0 && <span className="flex flex-none gap-2 font-mono text-[11px]">{adds > 0 && <span className="text-ok">+{adds}</span>}{dels > 0 && <span className="text-danger">-{dels}</span>}</span>}
              {f.review && (
                <span {...keepData} className="flex flex-none gap-1">
                  <span data-keep className="flex h-5 flex-none items-center rounded-[4px] border border-line px-2 text-[11px] text-ok">Keep</span>
                  <span data-reject className="flex h-5 flex-none items-center rounded-[4px] border border-line px-2 text-[11px] text-danger">Reject</span>
                </span>
              )}
              {f.review && <span data-kept className="hidden flex-none text-[11px] text-ok">kept</span>}
            </div>
            <div className="flex flex-none flex-col pb-1 font-mono text-[12px]">
              {f.diff.map((l, j) => (
                <div key={j} data-line className={`w-full min-w-0 px-3 ${l.startsWith("+ ") ? "bg-add text-ok" : l.startsWith("- ") ? "bg-del text-danger" : "text-muted"}`}>
                  <span className="whitespace-pre">{l}</span>
                  <div data-watch className="hidden text-accent">▸ Jason Bourne</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Proposal({ who, text, data }: { who: string; text: string; data?: Attrs }) {
  return (
    <div {...data} className="my-2 flex flex-col gap-2 rounded-ui border border-line p-3">
      <div>{who} · awaiting owner approval</div>
      <div>{text}</div>
      <div className="flex gap-2 font-sans"><Quiet data={{ "data-approve": "" }}>Approve prompt</Quiet><Quiet>Reject</Quiet></div>
    </div>
  );
}

export const Working = ({ agent, data }: { agent: string; data?: Attrs }) => (
  <div {...data} className="flex items-center gap-2 py-2 pl-10 font-sans text-[12px] text-muted">
    <span className="size-[7px] animate-pulse rounded-full bg-accent" />{agent} is working
  </div>
);

// ---- the window ------------------------------------------------------------------------------------

export type Person = { name: string; state: string; hand?: boolean };

const Rule = () => <span className="mx-1 h-[18px] w-px flex-none bg-line" />;

export function TopBar({ agent, who, folder, model = "Default", online, usage, share = true, role }: {
  agent: Agent; who: string; folder: string; model?: string; online: number; usage: string; share?: boolean; role?: string;
}) {
  return (
    <div className="relative flex h-[52px] items-center gap-1 overflow-hidden border-b border-line bg-surface pl-[84px] pr-4 font-sans">
      <span aria-hidden className="absolute left-[18px] top-[19px] flex gap-2">
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => <i key={c} className="block size-3 rounded-full" style={{ background: c }} />)}
      </span>
      <Ghost icon={ArrowLeftIcon} className="w-[30px] justify-center !px-0" />
      <span className="flex flex-none items-center gap-2 px-1"><AgentLogo agent={agent} /><b className="font-semibold">{agent[0].toUpperCase() + agent.slice(1)}</b></span>
      <span className="min-w-0 truncate px-2 text-[12px] text-faint @max-[759px]:hidden">{who}</span>
      <Rule />
      <Ghost icon={FolderOpenIcon} className="max-w-[150px]">{folder}</Ghost>
      <Ghost icon={CpuChipIcon} className="max-w-[140px] @max-[759px]:hidden">{model}</Ghost>
      <Ghost icon={AdjustmentsHorizontalIcon} className="w-[30px] justify-center !px-0" />
      <Rule />
      <Ghost className="@max-[759px]:hidden">Files</Ghost>
      <Ghost icon={CodeBracketSquareIcon}><span className="@max-[759px]:hidden">Terminal</span></Ghost>
      <Ghost icon={GlobeAltIcon}><span className="@max-[759px]:hidden">Browser</span></Ghost>
      <Ghost className="@max-[759px]:hidden">Git</Ghost>
      <span className="min-w-0 flex-1" />
      <span className="flex flex-none items-center gap-2 px-2 text-[12px] text-muted @max-[759px]:hidden"><i className="block size-[7px] rounded-full" style={{ background: "#3fb950" }} />{online} online</span>
      <Ghost icon={ChartBarIcon}><span data-live="usage">{usage}</span></Ghost>
      <Ghost icon={SwatchIcon} className="w-[30px] justify-center !px-0 @max-[759px]:hidden" />
      {share ? <Primary short className="ml-1">Share</Primary> : <span className="ml-1 rounded-ui bg-raised px-2 py-0.5 text-[12px] text-muted">{role}</span>}
    </div>
  );
}

export function PeopleBar({ people }: { people: Person[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-2 font-sans">
      {people.map((p) => (
        <span key={p.name} className="flex items-center gap-2 text-[12px]">
          <Face who={p.name} />
          <span>{p.name} · <span data-person={p.name}>{p.state}</span></span>
          {p.hand && <Quiet data={{ "data-hand": "" }}>Hand off</Quiet>}
        </span>
      ))}
    </div>
  );
}

export function Composer({ agent, busy = false, ctx, hint, data }: { agent: string; busy?: boolean; ctx: { used: string; max: string; frac: number }; hint: string; data?: boolean }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line px-5 pb-3 pt-3 font-mono">
      <div className="flex gap-3">
        <div {...(data ? { "data-live": "input" } : undefined)} className="flex h-9 w-full min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap rounded-ui border border-line bg-surface px-3 text-[13px] text-faint"><span data-live="typed" className="truncate">Prompt {agent}</span></div>
        <Quiet tall icon={PaperClipIcon}><span className="@max-[759px]:hidden">Attach</span></Quiet>
        <Quiet tall icon={CommandLineIcon}><span className="@max-[759px]:hidden">Commands &amp; tools</span><span className="hidden @max-[759px]:inline">Tools</span></Quiet>
        <Quiet tall><span className="@max-[759px]:hidden">Voice</span><span className="hidden @max-[759px]:inline">Mic</span></Quiet>
        <span className="relative inline-flex">
          <Primary icon={PaperAirplaneIcon} data={data ? { "data-live": "send" } : undefined} className={busy ? "invisible" : ""}>Send</Primary>
          {data && <span data-live="stop" className="absolute inset-0 inline-flex h-[34px] items-center justify-center gap-2 rounded-ui bg-danger px-4 font-semibold text-bg opacity-0"><StopIcon className={ic} aria-hidden />Stop</span>}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 text-[11px] text-faint">{hint}</div>
        <div className="flex flex-none items-center gap-2 text-[11px] text-muted">
          <span data-live="ctx-text">Context {ctx.used} of {ctx.max}</span>
          <span className="h-[5px] w-16 rounded-full bg-raised"><span data-live="ctx-bar" className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, ctx.frac * 100)}%` }} /></span>
        </div>
      </div>
    </div>
  );
}

export const HINT = "Start with @name to message a teammate instead of the agent. Type / for skills and commands.";

/** The window itself: macOS title bar, the bar, the people, the log and the composer. Content comes in as children. */
export function WindowFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`@container relative flex flex-col overflow-hidden rounded-[10px] border border-line bg-bg font-sans text-[14px] text-fg shadow-[0_40px_90px_-30px_rgba(0,0,0,0.75),0_2px_0_0_rgba(255,255,255,0.03)_inset] ${className}`} style={{ height: "var(--wh, 500px)" }}>
      {children}
    </div>
  );
}

/** The chat log: mono, anchored to the bottom, so new rows push older ones up the way the app scrolls. */
export function Log({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-5 py-4 font-mono text-[13px] [mask-image:linear-gradient(to_bottom,transparent,black_28px)] ${className}`}>{children}</div>;
}

// ---- popovers -------------------------------------------------------------------------------------

/** A modal panel as the app draws it: surface, border, large shadow. */
export function Popover({ width, children }: { width: number; children: ReactNode }) {
  return <div className="max-w-full overflow-hidden rounded-ui border border-line bg-surface font-sans text-[14px] text-fg shadow-[0_30px_70px_-20px_rgba(0,0,0,0.7)]" style={{ width }}>{children}</div>;
}
