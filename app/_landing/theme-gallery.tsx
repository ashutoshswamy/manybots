"use client";
import { useState } from "react";
import { THEMES, type Palette } from "./themes";

// Each card is drawn from that theme's own colours, so it is a true sample of what the app ships.
function Sample({ name, p }: { name: string; p: Palette }) {
  return (
    <figure className="overflow-hidden rounded-ui" style={{ background: p.bg, color: p.text }}>
      <div className="flex h-14">
        <div className="w-1/4" style={{ background: p.surface }} />
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-2.5">
          <span className="h-1.5 w-4/5 rounded-full" style={{ background: p.text }} />
          <span className="h-1.5 w-3/5 rounded-full" style={{ background: p.muted }} />
          <span className="h-1.5 w-1/3 rounded-full" style={{ background: p.accent }} />
        </div>
      </div>
      <figcaption className="px-2.5 py-1.5 text-xs font-medium" style={{ background: p.surface }}>{name}</figcaption>
    </figure>
  );
}

export default function ThemeGallery() {
  const [look, setLook] = useState<"dark" | "light">("dark");
  return (
    <div>
      <div role="group" aria-label="Appearance" className="inline-flex rounded-ui border border-line bg-bg p-0.5">
        {(["dark", "light"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={look === l} onClick={() => setLook(l)}
            className={`h-8 rounded-[5px] px-4 text-sm capitalize transition-colors ${look === l ? "bg-raised font-medium text-fg" : "text-muted hover:text-fg"}`}>{l}</button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {THEMES.map((t) => <Sample key={t.name} name={t.name} p={t[look]} />)}
      </div>
    </div>
  );
}
