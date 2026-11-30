"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useGSAP } from "@gsap/react";

const WIDE = 1136, NARROW = 420, PHONE = 560;

/**
 * Shows the window at its real size and scales it down to fit, never up. Below 760px the app itself switches to its narrow layout
 * (fewer labels, shorter bar), so a phone gets that layout at 420px wide instead of a tiny copy of the wide one.
 */
export default function FitWindow({ children, height = 500 }: { children: ReactNode; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  useGSAP(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, { scope: box });

  // Wide enough: draw the window at the width it has, up to its natural size, so the app's own narrow layout kicks in below 760px.
  // On a phone: the narrow layout at 420px, scaled to fit.
  const phone = !!w && w < PHONE;
  const base = phone ? NARROW : w ? Math.min(w, WIDE) : WIDE;
  const scale = phone ? w / NARROW : 1;
  const wh = phone ? height + 80 : height;
  return (
    <div ref={box} className="w-full" style={{ height: w ? wh * scale : wh }}>
      <div data-fit style={{ width: base, transformOrigin: "top left", transform: `scale(${scale})`, ["--wh" as string]: `${wh}px` } as CSSProperties}>{children}</div>
    </div>
  );
}
