"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { faq, topics } from "./faq";

gsap.registerPlugin(useGSAP);

/** Questions grouped by what the reader is worried about. One topic at a time, one answer open at a time. */
export default function FaqList() {
  const [topic, setTopic] = useState(topics[0]);
  const [open, setOpen] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = faq.filter(([, , t]) => t === topic);

  // Switching topic brings the new questions in one after another.
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-q]", { y: 16, opacity: 0, duration: 0.6, ease: "expo.out", stagger: 0.05, clearProps: "all" });
    });
  }, { scope: list, dependencies: [topic] });

  return (
    <div className="grid gap-10 lg:grid-cols-12">
      <div role="tablist" aria-label="Question topics" aria-orientation="vertical" className="flex gap-2 overflow-x-auto lg:col-span-4 lg:flex-col lg:gap-1 lg:overflow-visible">
        {topics.map((t) => {
          const n = faq.filter(([, , x]) => x === t).length;
          const on = t === topic;
          return (
            <button key={t} role="tab" aria-selected={on} aria-controls="faq-panel" id={`tab-${t}`} type="button"
              onClick={() => { setTopic(t); setOpen(null); }}
              className={`flex shrink-0 items-baseline justify-between gap-6 rounded-ui border px-4 py-3 text-left transition-colors lg:border-transparent lg:px-4 ${on ? "border-accent bg-bg text-fg lg:border-line" : "border-line text-muted hover:text-fg lg:hover:bg-bg/60"}`}>
              <span className="display text-xl">{t}</span>
              <span className="text-sm tabular-nums text-faint">{n}</span>
            </button>
          );
        })}
      </div>
      <div ref={list} id="faq-panel" role="tabpanel" aria-labelledby={`tab-${topic}`} className="lg:col-span-8">
        <ul className="border-t border-line">
          {items.map(([q, a]) => {
            const isOpen = open === q;
            return (
              <li key={q} data-q className="border-b border-line">
                <h3 className="font-sans">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : q)}
                    className="flex w-full items-center justify-between gap-6 py-5 text-left text-lg font-medium transition-colors hover:text-accent">
                    {q}
                    <PlusIcon className={`size-5 shrink-0 text-faint transition-transform duration-300 ${isOpen ? "rotate-45" : ""}`} aria-hidden />
                  </button>
                </h3>
                <div className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="overflow-hidden"><p className="max-w-[62ch] pb-6 text-muted">{a}</p></div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
