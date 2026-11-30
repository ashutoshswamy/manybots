// Kept apart from session.ts so code that only needs the lists doesn't pull in Redis.
export const AGENTS = ["claude", "codex", "antigravity"] as const;
export const MODES = ["host", "local"] as const;
export type AgentName = (typeof AGENTS)[number];
export type Mode = (typeof MODES)[number];
