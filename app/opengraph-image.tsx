import { ogImage } from "@/app/_site/og";

export const alt = "manybots: one agent, up to six people";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("One agent. Up to six people.", "Share a live Claude Code, Codex or Antigravity session.");
}
