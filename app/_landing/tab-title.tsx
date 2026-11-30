"use client";

import { useEffect } from "react";

// What the people in the room might be doing without you. Shown in the tab while it is in the background, one after another.
const NUDGES = [
  "John Wick is waiting for your approval",
  "Claude is working. Come watch",
  "Ethan Hunt tagged you in chat",
  "Your session is still live",
];

/** While this tab is in the background its title changes to something worth coming back for. It is restored the moment you return. */
export default function TabTitle() {
  useEffect(() => {
    let original = "";
    let timer: ReturnType<typeof setInterval> | undefined;
    let i = 0;

    const stop = () => {
      clearInterval(timer);
      timer = undefined;
      if (original) { document.title = original; original = ""; }
    };
    const onChange = () => {
      if (!document.hidden) return stop();
      original = document.title;
      document.title = NUDGES[i % NUDGES.length];
      timer = setInterval(() => { i += 1; document.title = NUDGES[i % NUDGES.length]; }, 3000);
    };

    document.addEventListener("visibilitychange", onChange);
    return () => { document.removeEventListener("visibilitychange", onChange); stop(); };
  }, []);
  return null;
}
