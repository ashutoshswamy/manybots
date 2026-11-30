import { neon } from "@neondatabase/serverless";

export type Row = Record<string, unknown>;
type Exec = (text: string, params: unknown[]) => Promise<Row[]>;

// Tests swap in an in-memory Postgres here; in the app this stays null and Neon is used.
let override: Exec | null = null;
export const setExecutor = (e: Exec | null) => { override = e; };

export const dbEnabled = () => override !== null || !!process.env.DATABASE_URL;

let client: ReturnType<typeof neon> | null = null;
let clientUrl = "";

export async function query(text: string, params: unknown[] = []): Promise<Row[]> {
  if (override) return override(text, params);
  const url = process.env.DATABASE_URL;
  if (!url) return [];
  if (!client || clientUrl !== url) { client = neon(url); clientUrl = url; }
  return (await client.query(text, params)) as Row[];
}
