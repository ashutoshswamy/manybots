"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from "@heroicons/react/24/outline";
import { THEMES } from "./themes";
import { applyTheme, KEY, readChoice, type Mode } from "./theme-apply";

const MODES: { id: Mode; label: string; Icon: typeof SunIcon }[] = [
  { id: "system", label: "System", Icon: ComputerDesktopIcon },
  { id: "light", label: "Light", Icon: SunIcon },
  { id: "dark", label: "Dark", Icon: MoonIcon },
];

export default function ThemeToggle() {
  const [choice, setChoice] = useState<{ name: string; mode: Mode }>({ name: THEMES[0].name, mode: "system" });
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useId();

  // Reads localStorage, which the server render can't see, so it has to happen after hydration.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setChoice(readChoice()); }, []);

  // "System" has to follow the OS while the page is open.
  useEffect(() => {
    if (choice.mode !== "system") return;
    const q = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme(choice.name, "system");
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, [choice]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); root.current?.querySelector("button")?.focus(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...root.current!.querySelectorAll<HTMLElement>("[data-item]")];
        const at = items.indexOf(document.activeElement as HTMLElement);
        items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  const pick = (next: { name: string; mode: Mode }) => {
    setChoice(next);
    applyTheme(next.name, next.mode);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };

  const current = THEMES.find((t) => t.name === choice.name) ?? THEMES[0];
  const item = "flex w-full items-center gap-3 rounded-[6px] px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-raised focus-visible:bg-raised";

  return (
    <div ref={root} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={menu} onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-2 rounded-ui border border-line px-3 text-sm text-fg transition-colors hover:bg-surface">
        <span className="size-3 rounded-full border border-line" style={{ background: current.dark.accent }} aria-hidden />
        <span className="hidden sm:inline">{current.name}</span>
        <span className="sr-only sm:hidden">Theme</span>
        <ChevronDownIcon className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={menu} role="menu" aria-label="Theme" className="absolute right-0 top-full z-50 mt-2 w-64 rounded-ui border border-line bg-surface p-1.5 shadow-xl shadow-black/20">
          <div className="px-2 pb-1 pt-1.5 text-xs text-faint">Theme</div>
          {THEMES.map((t) => (
            <button key={t.name} type="button" role="menuitemradio" aria-checked={t.name === choice.name} data-item className={item}
              onClick={() => pick({ ...choice, name: t.name })}>
              <span className="flex size-5 overflow-hidden rounded-full border border-line" aria-hidden>
                <span className="w-1/2" style={{ background: t.dark.bg }} /><span className="w-1/2" style={{ background: t.dark.accent }} />
              </span>
              <span className="flex-1">{t.name}</span>
              {t.name === choice.name && <CheckIcon className="size-4 text-accent" aria-hidden />}
            </button>
          ))}
          <div className="my-1.5 border-t border-line" />
          <div className="px-2 pb-1 text-xs text-faint">Appearance</div>
          <div role="group" aria-label="Appearance" className="grid grid-cols-3 gap-1 px-0.5 pb-0.5">
            {MODES.map(({ id, label, Icon }) => (
              <button key={id} type="button" data-item aria-pressed={choice.mode === id} onClick={() => pick({ ...choice, mode: id })}
                className={`flex flex-col items-center gap-1 rounded-[6px] py-2 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${choice.mode === id ? "bg-raised text-fg" : "text-muted hover:bg-raised hover:text-fg"}`}>
                <Icon className="size-4" aria-hidden />{label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
