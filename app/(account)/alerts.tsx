import Link from "next/link";
import type { Alert } from "@/lib/usage";

export const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));

export function Alerts({ alerts, link }: { alerts: Alert[]; link?: boolean }) {
  if (!alerts.length) return null;
  return (
    <ul role="alert" className="mb-6 space-y-2">
      {alerts.map((a) => (
        <li key={a.agent + a.period} className={`rounded-ui border px-4 py-3 text-sm ${a.level === "over" ? "border-danger text-danger" : "border-warn text-warn"}`}>
          <strong className="font-medium">{a.agent}</strong>{" "}
          {a.level === "over" ? "is over its limit" : "is close to its limit"} {a.period}: {tokens(a.used)} of {tokens(a.limit)} tokens.
          {link && <> <Link href="/usage" className="underline">Usage and limits</Link></>}
        </li>
      ))}
    </ul>
  );
}
