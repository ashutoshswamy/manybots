"use client";

import { useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/**
 * The three steps on the left, the app screen for each on the right. On desktop the screen follows your scroll through the steps and
 * you can also click one. Below desktop each step carries its own screen underneath.
 */
export default function HowStage({ steps, panels }: { steps: { title: string; body: string }[]; panels: ReactNode[] }) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useGSAP(() => {
    gsap.matchMedia().add("(min-width: 1024px)", () => {
      gsap.utils.toArray<HTMLElement>("[data-how-step]", root.current!).forEach((li, i) => {
        ScrollTrigger.create({ trigger: li, start: "top 55%", end: "bottom 55%", onToggle: (st) => { if (st.isActive) setActive(i); } });
      });
    });
  }, { scope: root });

  return (
    <div ref={root} className="grid gap-14 lg:grid-cols-12">
      <ol className="lg:col-span-5">
        {steps.map((s, i) => {
          const on = i === active;
          return (
            <li key={s.title} data-how-step className="relative pb-12 pl-12 last:pb-0 lg:min-h-[48vh]">
              {i < steps.length - 1 && <span aria-hidden className="absolute bottom-2 left-[13px] top-9 w-px bg-line" />}
              <span className={`absolute left-0 top-0.5 grid size-[26px] place-items-center rounded-full border text-[12px] font-semibold transition-colors duration-300 ${on ? "border-accent bg-raised text-accent" : "border-line bg-bg text-faint"}`}>{i + 1}</span>
              <button type="button" onClick={() => setActive(i)} aria-pressed={on} className="block text-left">
                <h3 className={`display text-2xl transition-colors duration-300 md:text-3xl ${on ? "text-fg" : "text-muted hover:text-fg"}`}>{s.title}</h3>
              </button>
              <p className={`mt-2 max-w-[42ch] transition-colors duration-300 ${on ? "text-muted" : "text-faint"}`}>{s.body}</p>
              <div className="mt-7 lg:hidden">{panels[i]}</div>
            </li>
          );
        })}
      </ol>
      <div className="hidden lg:col-span-7 lg:block">
        <div className="sticky top-24 rounded-[12px] border border-line bg-surface p-5">
          <div className="relative h-[40rem]">
            {panels.map((p, i) => (
              <div key={i} aria-hidden={i !== active} className={`absolute inset-0 overflow-hidden transition-[opacity,transform] duration-500 ease-out ${i === active ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}>{p}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
