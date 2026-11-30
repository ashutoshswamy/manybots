"use client";

import { useState } from "react";
import Link from "next/link";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";

const links = [["/#features", "Features"], ["/security", "Security"], ["/#faq", "Questions"], ["/sign-in", "Sign in"]] as const;

/** The nav links the bar hides below 768px. Closes on any link, Escape or outside tap. */
export default function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-menu"
        onClick={() => setOpen(!open)} className="inline-flex size-10 items-center justify-center rounded-ui text-muted hover:text-fg">
        {open ? <XMarkIcon className="size-5" aria-hidden /> : <Bars3Icon className="size-5" aria-hidden />}
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 top-16 z-30 cursor-default" />
          <nav id="mobile-menu" className="absolute inset-x-0 top-16 z-40 flex flex-col border-b border-line bg-bg px-5 py-2">
            {links.map(([href, name]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className="flex h-12 items-center text-base text-fg">{name}</Link>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}
