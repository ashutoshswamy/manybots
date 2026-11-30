"use client";

import { useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { TextPlugin } from "gsap/TextPlugin";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, TextPlugin);

// Motion language: premium. One signature ease, three durations, nothing overshoots.
// Every effect below has a job; each is named for it. All of it runs inside matchMedia, so reduced motion gets the plain page.
const EASE = "expo.out";
const SOFT = "power3.out";
const T = { quick: 0.4, base: 0.9, slow: 1.3 } as const;

// ScrollTrigger remembers the scroll position and puts it back after a reload. A reload should start at the top, so forget it once.
let reloadHandled = false;
function startAtTopOnReload() {
  if (reloadHandled) return;
  reloadHandled = true;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type !== "reload") return;
  // ScrollTrigger and the browser both try to put the page back; clear the memory, then go to the top again once layout has settled.
  ScrollTrigger.clearScrollMemory();
  window.scrollTo(0, 0);
  const top = () => { window.scrollTo(0, 0); ScrollTrigger.removeEventListener("refresh", top); };
  ScrollTrigger.addEventListener("refresh", top);
  setTimeout(() => window.scrollTo(0, 0), 350);
}

/** Wraps a page and brings it to life. Targets are found by class and data attribute inside this root, so the markup stays plain server HTML. */
export default function Motion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const pathname = usePathname(); // the site layout stays mounted across pages, so rebuild per page

  useGSAP(() => {
    startAtTopOnReload();
    const el = root.current!;
    const q = <T extends Element>(sel: string) => gsap.utils.toArray<T>(sel, el);
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Orientation: a hairline that fills as you read down the page.
      gsap.fromTo(".m-progress", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: document.body, start: "top top", end: "bottom bottom", scrub: 0.3 } });

      // Arrival, hero: the echoes grow out from the line (the logo's idea), the copy follows, then the window rises and its first messages settle in.
      if (q("[data-hero]").length) {
        const hero = gsap.timeline({ defaults: { ease: EASE } });
        hero
          .fromTo("[data-hero='line']", { yPercent: 55, opacity: 0 }, { yPercent: 0, opacity: 1, duration: T.slow, stagger: 0.12 }, 0.05)
          .fromTo(".echo[data-hero]", { "--e": 0 }, { "--e": 1, duration: 1.5, ease: SOFT }, 0.5)
          .fromTo("[data-hero='copy']", { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: T.base }, 0.45)
          .fromTo("[data-hero='card']", { y: 70, opacity: 0, scale: 0.985 }, { y: 0, opacity: 1, scale: 1, duration: T.slow }, 0.3)
          .from("[data-intro]", { y: 14, opacity: 0, duration: 0.55, stagger: 0.14, ease: SOFT }, 1.0);

        // Alive: the session is in use. Every beat below is something the app does, drawn as the app draws it.
        // John Wick clicks the prompt box, types and sends a prompt, James Bond's cursor approves it, the agent works and edits a file, Jason Bourne's cursor reads the diff,
        // James Bond keeps the change, and usage and context tick up. The chat scrolls the way a real one does. It pauses off screen.
        const one = (sel: string) => q<HTMLElement>(sel)[0];
        const win = one("[data-fit] > div");
        if (win && one("[data-live='shell']")) {
          const T0 = 2.8;
          const person = (name: string) => one(`[data-person='${name}']`);
          const sel = (s: string) => `[data-live='${s}']`;

          // The test run finishes: the pulsing dot becomes a check.
          gsap.timeline({ delay: T0 })
            .to(`${sel("shell")} [data-state-dot]`, { opacity: 0, duration: 0.25 })
            .to(`${sel("shell")} [data-state-ok]`, { opacity: 1, duration: 0.3 }, "<0.1");

          const use = { v: 24, ctx: 41.2 };
          const drawUse = () => { const u = one(sel("usage")); if (u) u.textContent = `Usage ${Math.round(use.v)}%`; };
          const drawCtx = () => {
            const t = one(sel("ctx-text")), b = one(sel("ctx-bar"));
            if (t) t.textContent = `Context ${use.ctx.toFixed(1)}k of 200k`;
            if (b) b.style.width = `${(use.ctx / 200) * 100}%`;
          };

          // Where an element sits inside the window, in the window's own units, whatever scale it is drawn at.
          const scaleOf = () => win.getBoundingClientRect().width / win.offsetWidth;
          const X = (s: string, f = 0.5) => () => { const r = one(s).getBoundingClientRect(), w = win.getBoundingClientRect(); return (r.left - w.left) / scaleOf() + (r.width / scaleOf()) * f; };
          const Y = (s: string, f = 0.5) => () => { const r = one(s).getBoundingClientRect(), w = win.getBoundingClientRect(); return (r.top - w.top) / scaleOf() + (r.height / scaleOf()) * f; };

          const cur = (id: string) => `[data-cur='${id}']`;
          const park = { maya: [0.8, 1.05], dev: [-0.06, 0.9], sam: [1.05, 0.5] } as const;
          const away = (id: keyof typeof park) => ({ x: () => win.offsetWidth * park[id][0], y: () => win.offsetHeight * park[id][1] });
          const L: gsap.core.Timeline = gsap.timeline({ repeat: -1, repeatDelay: 2, delay: T0 + 1.2, onRepeat: () => { L.invalidate(); } });
          const show = (s: string, at: number, display = "block") => L.set(sel(s), { display }, at).fromTo(sel(s), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: SOFT }, at + 0.01);
          const hide = (s: string, at: number) => L.to(sel(s), { opacity: 0, duration: 0.3 }, at).set(sel(s), { display: "none" }, at + 0.32);
          const state = (name: string, text: string, at: number) => L.call(() => { const p = person(name); if (p) p.textContent = text; }, undefined, at);
          // A cursor enters from where it was parked, goes to an element, and leaves again.
          const enter = (id: keyof typeof park, at: number) => L.set(cur(id), away(id), at - 0.01).to(cur(id), { opacity: 1, duration: 0.3 }, at);
          const leave = (id: keyof typeof park, at: number) => L.to(cur(id), { opacity: 0, duration: 0.4 }, at);
          const move = (id: string, s: string, at: number, d = 1.2, fx = 0.5, fy = 0.5) => L.to(cur(id), { x: X(s, fx), y: Y(s, fy), duration: d, ease: "power2.inOut" }, at);
          const press = (id: string, s: string, at: number) => L.to(s, { scale: 0.96, duration: 0.1, yoyo: true, repeat: 1, ease: "power2.inOut" }, at)
            .to(`${cur(id)} > span:first-child`, { scale: 0.88, duration: 0.1, yoyo: true, repeat: 1, transformOrigin: "0 0" }, at);

          // 1. John Wick clicks the prompt box, types, and sends. The proposal arrives and waits for the owner.
          const input = sel("input"), typed = sel("typed");
          const ink = (on: boolean) => () => { const i = one(input); if (i) { i.classList.toggle("text-fg", on); i.classList.toggle("text-faint", !on); } };
          enter("dev", 0.3);
          move("dev", input, 0.4, 1.0, 0.1);
          press("dev", input, 1.5);
          state("John Wick", "typing", 1.6);
          L.call(ink(true), undefined, 1.7).set(typed, { text: "" }, 1.7)
            .to(typed, { text: "Raise the limit to ten a minute", duration: 1.5, ease: "none" }, 1.7);
          move("dev", sel("send"), 3.3, 0.7);
          press("dev", sel("send"), 4.05);
          L.call(ink(false), undefined, 4.2).set(typed, { text: "Prompt claude" }, 4.2);
          show("prop", 4.2); state("John Wick", "watching", 4.2);
          leave("dev", 4.4);

          // 2. James Bond approves it. The prompt runs, so the agent is working and the host cannot hand off.
          enter("maya", 4.6);
          move("maya", "[data-approve]", 4.7, 1.4);
          press("maya", "[data-approve]", 6.2);
          hide("prop", 6.5);
          show("devmsg", 6.9); show("work", 7.2);
          state("James Bond", "running", 7.1);
          L.to("[data-hand]", { opacity: 0, duration: 0.25 }, 7.1);
          L.to(sel("send"), { opacity: 0, duration: 0.2 }, 7.1).to(sel("stop"), { opacity: 1, duration: 0.2 }, 7.1);
          leave("maya", 7.3);

          // 3. The agent edits the file: a running tool, then its check, and the diff opens.
          show("tool2", 8.1);
          L.to(`${sel("tool2")} [data-state-dot]`, { opacity: 0, duration: 0.25 }, 9.7)
            .to(`${sel("tool2")} [data-state-ok]`, { opacity: 1, duration: 0.3 }, 9.8)
            .set(`${sel("tool2")} [data-collapse]`, { display: "block" }, 9.9)
            .call(() => { const t = one(`${sel("tool2")} [data-toggle]`); if (t) t.textContent = "hide"; }, undefined, 9.9);

          // 4. What changed appears. Jason Bourne reads it line by line; his marker sits under the line his cursor is on.
          show("files", 10.5);
          const lines = q<HTMLElement>(`${sel("files")} [data-line]`), watch = q<HTMLElement>(`${sel("files")} [data-watch]`);
          enter("sam", 11.0);
          lines.forEach((l, i) => {
            const at = 11.3 + i * 1.5;
            L.to(cur("sam"), { x: () => X(`${sel("files")} [data-line]:nth-of-type(${i + 1})`, 0.3)(), y: () => Y(`${sel("files")} [data-line]:nth-of-type(${i + 1})`, 0.5)(), duration: 1.0, ease: "power2.inOut" }, at);
            L.set(watch[i], { display: "block" }, at + 1.0).set(watch[i], { display: "none" }, at + 1.5);
          });
          leave("sam", 11.3 + lines.length * 1.5);

          // 5. James Bond keeps the change.
          enter("maya", 14.2);
          move("maya", "[data-keep]", 14.3, 1.4);
          press("maya", "[data-keep]", 15.8);
          L.set(`${sel("files")} [data-keep]`, { display: "none" }, 16.0).set(`${sel("files")} [data-reject]`, { display: "none" }, 16.0)
            .set(`${sel("files")} [data-kept]`, { display: "block" }, 16.0);
          leave("maya", 16.3);

          // 6. The run ends: Claude answers, the button is Send again, usage and context have moved.
          hide("work", 16.5);
          show("done", 16.8);
          state("James Bond", "watching", 16.8);
          L.to(sel("stop"), { opacity: 0, duration: 0.2 }, 16.8).to(sel("send"), { opacity: 1, duration: 0.2 }, 16.8);
          L.to("[data-hand]", { opacity: 1, duration: 0.25 }, 16.8);
          L.to(use, { v: 25, ctx: 42.0, duration: 0.8, ease: SOFT, onUpdate: () => { drawUse(); drawCtx(); } }, 16.9);

          // 7. Everything clears, so the story can run again.
          L.to(`${sel("devmsg")}, ${sel("tool2")}, ${sel("files")}, ${sel("done")}`, { opacity: 0, duration: 0.5 }, 21.8)
            .set(`${sel("devmsg")}, ${sel("tool2")}, ${sel("files")}, ${sel("done")}`, { display: "none" }, 22.4)
            .set(`${sel("tool2")} [data-state-dot]`, { opacity: 1 }, 22.4).set(`${sel("tool2")} [data-state-ok]`, { opacity: 0 }, 22.4)
            .set(`${sel("tool2")} [data-collapse]`, { display: "none" }, 22.4)
            .set(`${sel("files")} [data-keep], ${sel("files")} [data-reject]`, { display: "flex" }, 22.4).set(`${sel("files")} [data-kept]`, { display: "none" }, 22.4)
            .call(() => { use.v = 24; use.ctx = 41.2; drawUse(); drawCtx(); const t = one(`${sel("tool2")} [data-toggle]`); if (t) t.textContent = "show"; }, undefined, 22.4);

          ScrollTrigger.create({ trigger: "[data-m='hero']", start: "top bottom", end: "bottom top", onToggle: (st) => { if (st.isActive) L.resume(); else L.pause(); } });
        }

        // Ambient: the headline's echoes breathe.
        gsap.to(".echo[data-hero]", { "--e": 1.14, duration: 3.4, ease: "sine.inOut", yoyo: true, repeat: -1, delay: 3.2 });
      }

      // Headings: each line unmasks upward as it arrives.
      q<HTMLElement>("main h2.display:not(:has(.sticky))").forEach((h) => {
        SplitText.create(h, {
          type: "lines", mask: "lines", autoSplit: true, linesClass: "m-line",
          onSplit: (self) => gsap.from(self.lines, { yPercent: 110, duration: T.base, ease: EASE, stagger: 0.1, scrollTrigger: { trigger: h, start: "top 88%", once: true } }),
        });
      });

      // Page titles on the inner pages.
      if (q("[data-m='pagehead']").length) {
        gsap.from("[data-m='pagehead'] > *", { y: 28, opacity: 0, duration: T.base, ease: EASE, stagger: 0.1, delay: 0.05 });
      }

      // Everything marked .reveal rises into place once, in the order it enters.
      gsap.set(".reveal", { opacity: 0, y: 36 });
      ScrollTrigger.batch(".reveal", {
        start: "top 90%", once: true,
        onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: T.base, ease: EASE, stagger: 0.1, overwrite: true }),
      });

      // The thread: the line fills as you read the steps, and each step lights when you pass it.
      const rail = q<HTMLElement>("[data-m='rail']")[0];
      if (rail) {
        gsap.fromTo(rail, { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: rail.parentElement, start: "top 65%", end: "bottom 55%", scrub: 0.4 } });
        q<HTMLElement>("[data-m='step']").forEach((step) =>
          ScrollTrigger.create({ trigger: step, start: "top 65%", toggleClass: { targets: step, className: "is-lit" } }));
      }

      // Fonts change line breaks and heights, so measure again once they are in.
      document.fonts?.ready.then(() => ScrollTrigger.refresh());
    });

    // Cause and effect: on desktop the transcript builds itself as you scroll, and each point beside it lights as its part appears.
    mm.add("(prefers-reduced-motion: no-preference) and (min-width: 1024px) and (min-height: 680px)", () => {
        const pin = q<HTMLElement>("[data-m='watch']")[0];
        if (!pin) return;
        gsap.set("[data-step]", { opacity: 0, y: 18 });
        gsap.set("[data-point]", { opacity: 0.3 });
        const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: pin, start: "top 96px", end: "+=1300", pin: true, scrub: 0.6, anticipatePin: 1, refreshPriority: -1 } });
        [0, 1, 2].forEach((i) => {
          tl.to(`[data-step="${i}"]`, { opacity: 1, y: 0, duration: 1, stagger: 0.45 }, i === 0 ? 0 : ">+=0.2")
            .to(`[data-point="${i}"]`, { opacity: 1, duration: 0.5 }, "<");
        });
        tl.to({}, { duration: 0.6 }); // a beat to read the finished transcript before the page moves on
        return () => { gsap.set("[data-step], [data-point]", { clearProps: "all" }); };
    });

    // The camera push: the hero holds for a moment as you scroll and the room comes toward you. The card grows, the echoed sessions fan apart
    // and the headline recedes, so leaving the hero feels like stepping into the session.
    mm.add("(prefers-reduced-motion: no-preference) and (min-width: 1024px) and (min-height: 640px)", () => {
      const hero = q<HTMLElement>("[data-m='hero']")[0];
      if (!hero) return;
      const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: hero, start: "top 64px", end: "+=560", pin: true, scrub: 0.6, anticipatePin: 1 } });
      tl.to("[data-hero='card']", { scale: 1.08, transformOrigin: "50% 45%", duration: 1 }, 0)
        .to("[data-hero='line'], [data-hero='copy']", { opacity: 0.25, x: -36, filter: "blur(3px)", duration: 1 }, 0);
    });

    // Pointer-only touches.
    mm.add("(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)", () => {
        const off: (() => void)[] = [];

        // The hero echoes trail behind the cursor; the card leans the other way a little.
        const heroEl = q<HTMLElement>("[data-m='hero']")[0];
        const echo = q<HTMLElement>(".echo[data-hero]")[0];
        const card = q<HTMLElement>("[data-hero='card']")[0];
        if (heroEl && echo) {
          const move = (e: PointerEvent) => {
            const r = heroEl.getBoundingClientRect();
            const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
            gsap.to(echo, { "--ex": `${-nx * 36}px`, "--ey": `${-ny * 22}px`, duration: 1.1, ease: SOFT, overwrite: "auto" });
            // The card tilts toward the pointer, as if it were a screen on a desk.
            if (card) gsap.to(card, { x: nx * -14, rotationY: nx * 6, rotationX: ny * -5, transformPerspective: 1400, duration: 1.2, ease: SOFT, overwrite: "auto" });
            
          };
          heroEl.addEventListener("pointermove", move);
          off.push(() => heroEl.removeEventListener("pointermove", move));
        }

        // Primary buttons lean toward the pointer.
        q<HTMLElement>(".magnet").forEach((b) => {
          const x = gsap.quickTo(b, "x", { duration: 0.5, ease: SOFT }), y = gsap.quickTo(b, "y", { duration: 0.5, ease: SOFT });
          const move = (e: PointerEvent) => { const r = b.getBoundingClientRect(); x((e.clientX - (r.left + r.width / 2)) * 0.22); y((e.clientY - (r.top + r.height / 2)) * 0.3); };
          const leave = () => { x(0); y(0); };
          b.addEventListener("pointermove", move); b.addEventListener("pointerleave", leave);
          off.push(() => { b.removeEventListener("pointermove", move); b.removeEventListener("pointerleave", leave); });
        });
        return () => off.forEach((f) => f());
    });
  }, { scope: root, dependencies: [pathname], revertOnUpdate: true });

  return (
    <div ref={root}>
      <div aria-hidden className="m-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left scale-x-0 bg-accent" />
      {children}
    </div>
  );
}
