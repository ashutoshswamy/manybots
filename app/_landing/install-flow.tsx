"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowLongRightIcon, FolderIcon } from "@heroicons/react/24/outline";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Mark } from "./wordmark";

gsap.registerPlugin(useGSAP, ScrollTrigger);

type Os = "macOS" | "Windows" | "Linux";

const steps: Record<Os, string[]> = {
  macOS: [
    "Open the .dmg and drag manybots to Applications.",
    "It is not signed yet, so macOS may call it damaged. Run the command below once in Terminal, then open the app.",
    "Sign in with your browser, then start or join a session.",
  ],
  Windows: [
    "Run the setup .exe.",
    "It is not signed yet, so SmartScreen warns. Click More info, then Run anyway. If the file is blocked, right-click it, open Properties, tick Unblock and Apply.",
    "Sign in with your browser, then start or join a session. Updates are manual on Windows for now.",
  ],
  Linux: [
    "Install the .deb with apt, or unpack the .tar.gz and run ./manybots/install.sh to register the manybots:// links.",
    "With the .tar.gz, make sure ~/.local/bin is on your PATH. It then updates itself.",
    "Sign in with your browser, then start or join a session. The built-in browser and voice input are macOS only for now.",
  ],
};

const cmds: Record<Os, string[][]> = {
  macOS: [["$", "xattr -dr com.apple.quarantine /Applications/manybots.app"]],
  Windows: [["", "SmartScreen: More info > Run anyway"]],
  Linux: [["$", "tar xzf manybots-linux-*.tar.gz"], ["$", "./manybots/install.sh"], ["", "installed to ~/.local/bin/manybots"]],
};

/** The install, drawn as what you do. Pick your system; the guide plays once as it scrolls into view. */
export default function InstallFlow() {
  const root = useRef<HTMLDivElement>(null);
  // Start on the visitor's own system. The server render says macOS, and React swaps in the real answer on the client.
  const detected = useSyncExternalStore(() => () => {}, () => (/Windows/i.test(navigator.userAgent) ? "Windows" : /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? "Linux" : "macOS") as Os, () => "macOS" as Os);
  const [picked, setOs] = useState<Os | null>(null);
  const os = picked ?? detected;

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const r = root.current!;
      const items = gsap.utils.toArray<HTMLElement>("[data-install-step]", r);
      gsap.set(items, { opacity: 0.35 });
      const tl = gsap.timeline({ scrollTrigger: { trigger: r, start: "top 85%", once: true }, defaults: { ease: "expo.inOut" } });

      if (os === "macOS") {
        // The drag: the app slides along the line into Applications, the folder takes the accent, then each step lights in order.
        const track = r.querySelector<HTMLElement>("[data-track]")!, app = r.querySelector<HTMLElement>("[data-app]")!, dest = r.querySelector<HTMLElement>("[data-dest]")!;
        const reach = () => track.clientWidth - app.offsetWidth - dest.offsetWidth - 8;
        tl.to(app, { x: reach, duration: 1.4 }, 0.3)
          .to(dest, { borderColor: "var(--accent)", duration: 0.5, ease: "power2.out" }, "-=0.35")
          .to(app, { scale: 0.5, opacity: 0, duration: 0.35, ease: "power2.in" }, "-=0.2")
          .fromTo("[data-docked]", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.45, ease: "expo.out" }, "<0.15");
      } else {
        // The terminal: each command appears in turn, then the steps light.
        tl.from("[data-cmd]", { opacity: 0, y: 8, duration: 0.5, stagger: 0.45, ease: "power2.out" }, 0.3);
      }
      tl.to(items, { opacity: 1, duration: 0.5, stagger: 0.28, ease: "power2.out" }, "-=0.1");
    });
  }, { scope: root, dependencies: [os], revertOnUpdate: true });

  return (
    <div ref={root} className="rounded-ui border border-line bg-surface p-6 md:p-8">
      <div role="radiogroup" aria-label="Your system" className="inline-flex rounded-ui border border-line bg-bg p-0.5">
        {(["macOS", "Windows", "Linux"] as const).map((o) => (
          <button key={o} type="button" role="radio" aria-checked={os === o} onClick={() => setOs(o)}
            className={`h-8 rounded-[5px] px-4 text-sm transition-colors ${os === o ? "bg-raised font-medium text-fg" : "text-muted hover:text-fg"}`}>{o}</button>
        ))}
      </div>

      {os === "macOS" && (
        <div data-track className="mt-6 flex items-center gap-2" aria-hidden>
          <div data-app className="relative z-10 grid size-24 shrink-0 place-items-center gap-1 rounded-ui border border-line bg-bg p-3 text-center shadow-[0_14px_34px_-16px_rgba(0,0,0,0.55)]">
            <Mark className="size-9" />
            <span className="text-xs font-medium">manybots</span>
          </div>
          <div className="flex min-w-0 flex-1 items-center text-faint"><span className="h-px flex-1 border-t border-dashed border-line" /><ArrowLongRightIcon className="size-6 shrink-0" /></div>
          <div data-dest className="relative grid size-24 shrink-0 place-items-center gap-1 rounded-ui border border-dashed border-line bg-bg p-3 text-center">
            <FolderIcon className="size-9 text-accent" />
            <span className="text-xs font-medium">Applications</span>
            <span data-docked className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-ui border border-accent bg-bg opacity-0"><Mark className="size-4" /></span>
          </div>
        </div>
      )}
      <div className="mt-6 overflow-x-auto rounded-ui border border-line bg-bg p-4 font-mono text-[13px] leading-relaxed" aria-label="Commands">
        {cmds[os].map(([p, c]) => (
          <div key={c} data-cmd className={p ? "" : "text-faint"}>{p && <span className="text-accent">{p} </span>}{c}</div>
        ))}
      </div>

      <ol className="mt-8 space-y-4">
        {steps[os].map((s, i) => (
          <li key={s} data-install-step className="flex gap-4 text-muted">
            <span className="grid size-6 shrink-0 place-items-center rounded-ui bg-raised text-sm font-semibold tabular-nums text-fg">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
