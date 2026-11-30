import { ImageResponse } from "next/og";

// One look for every social card: the dark manybots palette, the mark, a title and a line under it.
export function ogImage(title: string, line: string) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#131316", color: "#f4f1f3" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 700 }}>
          <svg width="52" height="52" viewBox="0 0 24 24">
            <path d="M2 9V5a3 3 0 0 1 3-3h6" fill="none" stroke="#ff5c8a" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M5 12V8a3 3 0 0 1 3-3h6" fill="none" stroke="#ff5c8a" strokeWidth="1.7" strokeLinecap="round" />
            <path fill="#ff5c8a" fillRule="evenodd" d="M11 8h7a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3ZM12 12.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM17 12.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" />
          </svg>
          manybots
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 80, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>{title}</div>
          <div style={{ fontSize: 34, color: "#a9a5af", lineHeight: 1.3 }}>{line}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
