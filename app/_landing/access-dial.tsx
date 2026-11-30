"use client";

import { useState } from "react";
import { ChevronRightIcon, CursorArrowRaysIcon } from "@heroicons/react/24/outline";
import { Mark } from "./wordmark";

// What each level opens, as the app enforces it. Picking one here changes nothing real; it shows what changes in a session.
const levels = [
  {
    name: "Files only", note: "The default",
    summary: "Reads and edits files in your folder. Nothing else.",
    open: ["Read and edit files in your folder", "Claude: no shell. Codex: a sandboxed shell. Antigravity: edits only"],
    closed: ["Web search and fetch", "Anything outside the folder"],
  },
  {
    name: "Files + web", note: "Adds the web",
    summary: "Adds web search and fetch. Everything else stays closed.",
    open: ["Everything in Files only", "Web search and fetch"],
    closed: ["Unrestricted commands", "Anything outside the folder"],
  },
  {
    name: "Everything", note: "Asks twice",
    summary: "Any command, any tool, no sandbox. It asks for a second confirmation first.",
    open: ["Any command and any tool", "No sandbox"],
    closed: [],
  },
] as const;

// Nested zones, widest first. A zone is reachable once the chosen level is at least `from`.
const zones = [
  { label: "Anywhere on your computer", inset: 0, from: 2, tone: "warn" },
  { label: "The web", inset: 15, from: 1, tone: "accent" },
  { label: "Your folder", inset: 31, from: 0, tone: "accent" },
] as const;

const on = {
  accent: "border-accent bg-[color-mix(in_srgb,var(--accent)_11%,transparent)] text-fg",
  warn: "border-warn bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] text-fg",
} as const;

export default function AccessDial() {
  const [i, setI] = useState(0);
  return (
    <div className="grid items-start gap-12 lg:grid-cols-12 lg:gap-10">
      <fieldset className="lg:col-span-5">
        <legend className="sr-only">Access level</legend>
        <p className="mb-4 flex items-center gap-2 text-sm text-muted"><CursorArrowRaysIcon className="size-4 shrink-0 text-accent" aria-hidden />Pick a level to see how far it reaches.</p>
        <ul className="border-t border-line">
          {levels.map((l, n) => {
            const active = i === n;
            return (
              <li key={l.name} className="border-b border-line">
                <label className={`group relative block cursor-pointer py-5 pl-5 pr-3 transition-colors duration-300 ${active ? "" : "hover:bg-bg/60"}`}>
                  <input type="radio" name="access" className="peer sr-only" checked={active} onChange={() => setI(n)} />
                  <span aria-hidden className={`absolute inset-y-0 left-0 w-0.5 transition-colors duration-300 ${active ? (n === 2 ? "bg-warn" : "bg-accent") : "bg-transparent group-hover:bg-line"}`} />
                  <span className="absolute inset-0 rounded-ui peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[-2px] peer-focus-visible:outline-accent" aria-hidden />
                  <span className="flex items-center gap-4">
                    <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-300 ${active ? (n === 2 ? "border-warn" : "border-accent") : "border-faint group-hover:border-fg"}`}>
                      <span className={`size-2.5 rounded-full transition-transform duration-300 ${active ? `scale-100 ${n === 2 ? "bg-warn" : "bg-accent"}` : "scale-0 bg-fg"} ${active ? "" : "group-hover:scale-50"}`} />
                    </span>
                    <span className={`display flex-1 text-2xl transition-colors duration-300 ${active ? "text-fg" : "text-muted group-hover:text-fg"}`}>{l.name}</span>
                    <span className="text-sm text-faint">{l.note}</span>
                    <ChevronRightIcon className={`size-4 shrink-0 text-faint transition-transform duration-300 ${active ? "rotate-90" : "group-hover:translate-x-0.5 group-hover:text-fg"}`} aria-hidden />
                  </span>
                  <span className={`grid pl-9 transition-[grid-template-rows,opacity] duration-500 ease-out ${active ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`} aria-hidden={!active}>
                    <span className="overflow-hidden">
                      <span className="mt-3 block max-w-[46ch] text-muted">{l.summary}</span>
                      <span className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                        <span>
                          <span className="font-semibold text-ok">Open</span>
                          <span className="mt-2 block space-y-1.5 text-muted">{l.open.map((t) => <span key={t} className="block">{t}</span>)}</span>
                        </span>
                        <span>
                          <span className="font-semibold text-muted">Closed</span>
                          <span className="mt-2 block space-y-1.5 text-muted">{l.closed.length ? l.closed.map((t) => <span key={t} className="block">{t}</span>) : <span className="block">Nothing. Use it only where you would let the agent loose.</span>}</span>
                        </span>
                      </span>
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="lg:col-span-6 lg:col-start-7">
        <div className="relative mx-auto aspect-square w-full max-w-[34rem]" role="img" aria-label={`Reach at ${levels[i].name}: ${zones.filter((z) => i >= z.from).map((z) => z.label).reverse().join(", ")}`}>
          {zones.map((z) => {
            const open = i >= z.from;
            return (
              <div
                key={z.label}
                onClick={(e) => { e.stopPropagation(); setI(z.from); }}
                title={`Show ${levels[z.from].name}`}
                className={`pointer-events-auto absolute cursor-pointer rounded-ui border transition-[background-color,border-color,color] duration-500 ${open ? on[z.tone] : "border-dashed border-line text-faint hover:border-faint hover:text-muted"}`}
                style={{ inset: `${z.inset}%` }}
              >
                <span className="absolute left-3 top-2.5 text-xs font-medium sm:text-sm">{z.label}</span>
              </div>
            );
          })}
          <div className="absolute inset-0 grid place-items-center">
            <span className="grid size-14 place-items-center rounded-ui border border-line bg-bg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)]"><Mark className="size-7" /></span>
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-muted" aria-live="polite">{i < 2 ? "The agent only ever works in the folder you pick." : "Nothing is fenced off. Use it only where you would let the agent loose."}</p>
      </div>
    </div>
  );
}
