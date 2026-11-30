// Previews of the app's screens, built from app-ui.tsx so each one matches the app's own layout, labels and states.
// Example data, not screenshots.
import type { ReactNode } from "react";
import { LinkIcon } from "@heroicons/react/24/outline";
import {
  ChatRow, Composer, FilesCard, HINT, Label, Log, Mention, MsgRow, PeopleBar, Popover, Quiet, Segment, ToolRow, TopBar, WindowFrame,
} from "./app-ui";
import { HeroWindow } from "./hero-window";
import FitWindow from "./fit-window";

export function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-ui border border-line bg-bg shadow-[0_24px_60px_-30px_rgba(0,0,0,0.5)] ${className}`}>{children}</div>;
}

/** The hero's session, with the people and the prompt that play through it. */
export const SessionPreview = HeroWindow;

/** The Share menu: who may edit through an invite link, and the read-only web link. */
export function InvitePreview({ copied = false }: { copied?: boolean }) {
  return (
    <Popover width={280}>
      <div className="flex flex-col gap-2 p-3">
        <Label>Invite a teammate</Label>
        <Segment options={["Can edit", "Watch only"]} active="Can edit" />
        <Quiet icon={LinkIcon}>{copied ? "Link copied" : "Copy invite link"}</Quiet>
        <div className="my-1 h-px bg-line" />
        <Label>Read-only page</Label>
        <Quiet>Copy read-only link</Quiet>
      </div>
    </Popover>
  );
}

/** The Commands & tools panel. */
export function ToolsPreview() {
  const rows: [string, string, string][] = [
    ["/review", "built-in", "Review a pull request"],
    ["/compact", "built-in", "Clear history, keep a summary"],
    ["/security-review", "built-in", "Review pending changes for security issues"],
    ["/frontend-design", "skill", "Design a distinctive interface"],
    ["/code-review", "plugin", "Review the current diff"],
  ];
  return (
    <Popover width={480}>
      <div className="flex flex-col gap-3 p-3">
        <div className="flex items-baseline justify-between"><b className="font-semibold">Claude commands and tools</b><span className="text-[11px] text-muted">5 of 71 tools allowed</span></div>
        <div className="flex flex-col gap-2">
          <Segment options={["Files only", "Files + web", "Everything"]} active="Files only" />
          <div className="max-w-[440px] text-[12px] text-muted">Reads and edits files in the folder. No shell on Claude, a sandboxed shell on Codex, edits only on Antigravity.</div>
        </div>
        <Segment options={["Commands 71", "Tools 71", "Plugins 4", "Prompts 0"]} active="Commands 71" />
        <div className="flex h-9 w-full items-center rounded-ui border border-line bg-surface px-3 text-[13px] text-faint">Search</div>
      </div>
      <div className="border-t border-line">
        {rows.map(([name, source, desc]) => (
          <div key={name} className="flex flex-col px-3 py-1">
            <div className="flex justify-between gap-3"><span className="font-mono text-[12px] text-accent">{name}</span><span className="flex-none text-[11px] text-faint">{source}</span></div>
            <div className="text-[12px] text-muted">{desc}</div>
          </div>
        ))}
      </div>
    </Popover>
  );
}

function BarRow({ name, pct, note }: { name: string; pct: number; note: string }) {
  const color = pct >= 90 ? "var(--danger)" : pct >= 75 ? "var(--warn)" : "var(--accent)";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-[12px]"><span className="text-fg">{name}</span><span className="text-muted">{pct}% used</span></div>
      <div className="h-1.5 w-full rounded-full bg-raised"><div className="h-full rounded-full" style={{ width: `${Math.max(2, pct)}%`, background: color }} /></div>
      <div className="text-[11px] text-faint">{note}</div>
    </div>
  );
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col gap-0.5"><div className="text-[11px] text-muted">{label}</div><div className="text-[15px] font-semibold">{value}</div></div>
);

/** The usage panel: plan windows, context, this session, by person, and the budget. */
export function UsagePreview() {
  return (
    <Popover width={360}>
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between"><b className="font-semibold">Claude usage</b><span className="text-[12px] text-muted">claude-sonnet-5-5</span></div>
        <div className="flex flex-col gap-3">
          <Label>Plan limits</Label>
          <BarRow name="5-hour window" pct={24} note="resets in 3h 12m" />
          <BarRow name="7-day window" pct={8} note="resets in 5d 2h" />
          <div className="text-[11px] text-faint">As of the last run, on the host&apos;s plan.</div>
        </div>
        <div className="flex flex-col gap-3">
          <Label>Context</Label>
          <BarRow name="Context window" pct={21} note="41.2k of 200k tokens in this conversation" />
        </div>
        <div className="flex flex-col gap-3">
          <Label>This session</Label>
          <div className="flex gap-6"><Stat label="Runs" value="6" /><Stat label="Time working" value="4m" /></div>
          <div className="flex gap-6"><Stat label="Input" value="12.4k" /><Stat label="Cached" value="118k" /><Stat label="Output" value="3.1k" /></div>
          <Stat label="Cost at list price" value="$0.42" />
        </div>
        <div className="flex flex-col gap-1">
          <Label>By person</Label>
          {[["James Bond", "4 runs, 11.2k tokens, $0.28"], ["John Wick", "2 runs, 4.3k tokens, $0.14"]].map(([n, v]) => (
            <div key={n} className="flex justify-between text-[13px]"><span>{n}</span><span className="text-muted">{v}</span></div>
          ))}
        </div>
        <div className="text-[11px] text-faint">Cost is the list-price equivalent. On a subscription you are not billed per token.</div>
        <div className="flex flex-col gap-2">
          <Label>Budget</Label>
          <div className="flex flex-wrap gap-2"><Segment options={["Spend ($)", "Plan (%)"]} active="Spend ($)" /><Segment options={["Warn", "Stop"]} active="Warn" /></div>
          <div className="flex items-center gap-2"><div className="flex h-9 w-24 items-center rounded-ui border border-line bg-surface px-3 text-[13px]">5</div><span className="text-[12px] text-muted">dollars in this session</span></div>
          <div className="text-[11px] text-faint">At the limit you get a warning. Set Stop to block prompts. 0 turns the limit off.</div>
        </div>
      </div>
    </Popover>
  );
}

export function MiniChart() {
  const days = [0, 2, 1, 4, 3, 0, 0, 5, 7, 4, 6, 3, 0, 1, 8, 9, 6, 5, 2, 0, 0, 7, 10, 8, 6, 9, 4, 0, 3, 11];
  const max = Math.max(...days);
  return (
    <div className="flex h-20 items-end gap-0.5" aria-hidden>
      {days.map((d, i) => (
        <div key={i} className={`flex-1 rounded-[2px] ${d ? "bg-accent" : "bg-raised"}`} style={{ height: `${d ? Math.max(8, (d / max) * 100) : 4}%` }} />
      ))}
    </div>
  );
}

export function RecentPreview() {
  const rows: [string, string][] = [
    ["Add rate limiting to the login route", "claude, owner, 2h ago"],
    ["Why is the signup test flaky?", "codex, editor, yesterday"],
    ["Review the payment retry logic", "claude, viewer, 3d ago"],
  ];
  return (
    <ul className="space-y-1">
      {rows.map(([t, m]) => (
        <li key={t} className="rounded-ui px-2 py-1.5">
          <div className="truncate text-[13px]">{t}</div>
          <div className="text-[11px] text-muted">{m}</div>
        </li>
      ))}
    </ul>
  );
}


/** A second session, run by Codex on a guest's own machine: command output, one changed file, a note between teammates. The rows marked data-step are played in as you scroll. */
export function ActivityPreview() {
  return (
    <FitWindow height={500}>
      <WindowFrame>
        <TopBar agent="codex" who="Everyone runs locally" folder="api" online={2} usage="Usage 3.4k" />
        <PeopleBar people={[{ name: "Jason Bourne", state: "typing" }, { name: "James Bond", state: "watching" }]} />
        <Log>
          <MsgRow who="Jason Bourne">Why is the signup test flaky?</MsgRow>
          <MsgRow who="Codex" agent="codex">I&apos;ll run it a few times and see how it fails.</MsgRow>
          <div data-step="0"><ToolRow name="Shell" summary="npm test -- signup --repeat 5" open diff={["FAIL  signup.test.ts", "  expected token to be valid, got expired", "Tests: 1 failed, 4 passed"]} /></div>
          <div data-step="0"><ToolRow name="Shell" summary="grep -rn Date.now src/signup" /></div>
          <div data-step="1"><FilesCard files={[{ kind: "M", path: "src/signup/token.ts", review: true, diff: ["- const now = Date.now()", "+ const now = clock.now()"] }]} /></div>
          <div data-step="2"><MsgRow who="Codex" agent="codex">The token expiry uses the wall clock. I moved it behind a clock you can pass in.</MsgRow></div>
          <div data-step="2"><ChatRow who="James Bond"><Mention>@JasonBourne</Mention> that matches what I saw yesterday.</ChatRow></div>
        </Log>
        <Composer agent="codex" ctx={{ used: "18.6k", max: "200k", frac: 0.093 }} hint={HINT} />
      </WindowFrame>
    </FitWindow>
  );
}
