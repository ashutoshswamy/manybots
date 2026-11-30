import type { Entry } from "@/lib/chat";

// Shared by the live read-only view and the saved history, so both show a conversation the same way.
export default function ChatLog({ entries }: { entries: Entry[] }) {
  const images = new Map(entries.filter(({ event }) => event.type === "join" && event.mid && event.image).map(({ event }) => [event.mid, event.image]));
  return (
    <ol className="space-y-4">
      {entries.map(({ seq, event }) => {
        if (!event.text) return null;
        const image = images.get(event.mid);
        return (
          <li key={seq} className="rounded-xl border border-current/15 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              {/* eslint-disable-next-line @next/next/no-img-element -- Clerk images load directly so viewing a transcript never proxies an external URL. */}
              {image && <img src={image} alt="" width={24} height={24} className="rounded-full object-cover" />}
              {event.who ?? (event.type === "error" ? "Run error" : "Agent")}
            </div>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{event.text}</p>
          </li>
        );
      })}
    </ol>
  );
}
