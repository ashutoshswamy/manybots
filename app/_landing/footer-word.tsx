"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const WORD = "manybots";

/**
 * The closing word: one clean line of type that closes the page like a signature.
 * It rises letter by letter, an accent wash sweeps across it once, and after that each letter answers the pointer.
 * Colour is never left inline: the resting colour and the hover colour come from CSS tokens, so a theme switch applies at once.
 */
export default function FooterWord() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const el = root.current!;
    const chars = gsap.utils.toArray<HTMLElement>("[data-c]", el);
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.set(chars, { yPercent: 60, opacity: 0 });
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top 98%", once: true } });
      tl.to(chars, { yPercent: 0, opacity: 1, duration: 1.1, ease: "expo.out", stagger: 0.07 });
      // The sweep: each letter takes the accent for a moment, then hands its colour back to the stylesheet.
      chars.forEach((c, i) => {
        tl.to(c, { color: accent(), duration: 0.3, ease: "power2.out" }, 0.5 + i * 0.07)
          .set(c, { clearProps: "color" }, 0.95 + i * 0.07);
      });
    });

    mm.add("(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)", () => {
      const off: (() => void)[] = [];
      chars.forEach((c) => {
        const on = () => gsap.to(c, { y: -18, duration: 0.3, ease: "power3.out", overwrite: "auto" });
        const out = () => gsap.to(c, { y: 0, duration: 0.8, ease: "power3.out", overwrite: "auto" });
        c.addEventListener("pointerenter", on); c.addEventListener("pointerleave", out);
        off.push(() => { c.removeEventListener("pointerenter", on); c.removeEventListener("pointerleave", out); });
      });
      return () => off.forEach((f) => f());
    });
  }, { scope: root });

  return (
    <div ref={root} aria-hidden className="mx-auto mt-12 max-w-[1200px] select-none overflow-hidden px-5 md:px-8">
      {/* Tight line height, with room below for the descender of the y so the word always reads manybots. */}
      <p className="display flex justify-center pb-[0.2em] text-[clamp(3.5rem,16.5vw,15rem)] leading-[0.85]">
        {WORD.split("").map((c, i) => <span key={i} data-c className="pointer-events-auto inline-block cursor-default text-line transition-colors duration-500 hover:text-accent">{c}</span>)}
      </p>
    </div>
  );
}
