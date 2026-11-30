// The app's "start a session" screen, from desktop/src/main.rs (start_panel): pick an agent, decide who runs it, set up the workspace.
import type { ReactNode } from "react";
import { CheckIcon, PlusIcon } from "@heroicons/react/24/outline";
import { AdjustmentsHorizontalIcon, CpuChipIcon, FolderOpenIcon } from "@heroicons/react/24/outline";
import { AgentLogo, Primary, Quiet, Segment, type Agent } from "./app-ui";

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <span className="mt-0.5 grid size-[26px] flex-none place-items-center rounded-full bg-raised text-[12px] font-semibold text-accent">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-0.5"><div className="text-[16px] font-semibold">{title}</div><div className="text-[12px] text-muted">{hint}</div></div>
        {children}
      </div>
    </div>
  );
}

const pick = (on: boolean) => `rounded-ui border p-4 ${on ? "border-accent bg-raised" : "border-line bg-surface"}`;

function AgentCard({ agent, on }: { agent: Agent; on: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col gap-3 ${pick(on)}`}>
      <div className="flex items-center justify-between"><AgentLogo agent={agent} size={22} />{on && <CheckIcon className="size-4 text-accent" aria-hidden />}</div>
      <div className="flex flex-col gap-0.5">
        <div className="font-semibold">{agent[0].toUpperCase() + agent.slice(1)}</div>
        <div className="flex items-center gap-2 text-[12px] text-muted"><i className="block size-[7px] rounded-full bg-ok" />Ready</div>
      </div>
    </div>
  );
}

function ModeCard({ on, title, note }: { on: boolean; title: string; note: string }) {
  return (
    <div className={`flex min-w-0 flex-1 gap-3 ${pick(on)}`}>
      <span className={`mt-0.5 grid size-4 flex-none place-items-center rounded-full border ${on ? "border-accent" : "border-faint"}`}>{on && <i className="block size-[7px] rounded-full bg-accent" />}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1"><div className="font-semibold">{title}</div><div className="text-[12px] text-muted">{note}</div></div>
    </div>
  );
}

function Setting({ name, desc, children }: { name: string; desc: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5"><div className="text-[13px] font-medium">{name}</div><div className="text-[12px] text-muted">{desc}</div></div>
      <div className="flex-none">{children}</div>
    </div>
  );
}

export function StartPanel() {
  return (
    <div className="@container flex flex-col gap-7 font-sans text-[14px] text-fg">
      <Step n={1} title="Pick an agent" hint="It runs on the machine of whoever runs the prompt.">
        <div className="flex gap-3 @max-[560px]:flex-col"><AgentCard agent="claude" on /><AgentCard agent="codex" on={false} /><AgentCard agent="antigravity" on={false} /></div>
      </Step>
      <Step n={2} title="Decide who runs it" hint="You can invite people either way.">
        <div className="flex gap-3 @max-[560px]:flex-col">
          <ModeCard on title="Host runs" note="Every prompt runs on your machine and your plan. Guests need nothing installed." />
          <ModeCard on={false} title="Everyone runs their own" note="Each person's prompts run on their own machine and plan. Everyone needs the agent installed, and files stay local." />
        </div>
      </Step>
      <Step n={3} title="Set up the workspace" hint="Where it works and what it may touch.">
        <div className="flex flex-col">
          <Setting name="Working folder" desc="The agent can read and change files here. Anyone you let prompt in host mode can ask it to.">
            <div className="flex items-center gap-2">
              <div className="flex h-[30px] max-w-[200px] items-center truncate rounded-ui border border-line bg-bg px-3 font-mono text-[12px]">manybots</div>
              <Quiet icon={FolderOpenIcon}>Choose folder</Quiet>
            </div>
          </Setting>
          <Setting name="Model and controls" desc="Which model answers, how hard it thinks, and its limits.">
            <div className="flex gap-2"><Quiet icon={CpuChipIcon}>Default</Quiet><Quiet icon={AdjustmentsHorizontalIcon} /></div>
          </Setting>
          <div className="flex flex-col gap-2 border-t border-line py-3">
            <div className="text-[13px] font-medium">Agent access</div>
            <Segment options={["Files only", "Files + web", "Everything"]} active="Files only" />
            <div className="max-w-[440px] text-[12px] text-muted">Reads and edits files in the folder. No shell on Claude, a sandboxed shell on Codex, edits only on Antigravity.</div>
          </div>
        </div>
      </Step>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-line bg-surface p-4">
        <div className="min-w-0 truncate text-[13px] text-muted">Claude · host runs · manybots</div>
        <Primary icon={PlusIcon} className="!h-10 !px-6">Create session</Primary>
      </div>
    </div>
  );
}
