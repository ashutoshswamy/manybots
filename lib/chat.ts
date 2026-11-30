import type { Ev } from "./session";

export type Entry = { seq: number; event: Ev };

/** Streamed agent output arrives in many small chunks; show each reply as one message. */
export function append(current: Entry[], incoming: Entry[]) {
  const next = [...current];
  for (const entry of incoming) {
    const prev = next.at(-1);
    if (prev?.event.type === "agent" && entry.event.type === "agent") {
      next[next.length - 1] = { ...prev, event: { ...prev.event, text: (prev.event.text ?? "") + (entry.event.text ?? "") } };
    } else {
      next.push(entry);
    }
  }
  return next;
}
