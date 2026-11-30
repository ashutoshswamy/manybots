import { THEMES, type Palette } from "./themes";

export type Mode = "system" | "light" | "dark";
export const KEY = "manybots-theme";

const VARS: Record<keyof Palette, string> = {
  bg: "--bg", surface: "--surface", raised: "--raised", border: "--border", text: "--text", muted: "--muted", faint: "--faint",
  accent: "--accent", onAccent: "--on-accent", ok: "--ok", warn: "--warn", danger: "--danger", addBg: "--add", delBg: "--del",
};

/** Paints a theme onto <html>. The CSS in globals.css is the fallback before this runs. */
export function applyTheme(name: string, mode: Mode) {
  const t = THEMES.find((x) => x.name === name) ?? THEMES[0];
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const p = dark ? t.dark : t.light;
  const s = document.documentElement.style;
  for (const k of Object.keys(VARS) as (keyof Palette)[]) s.setProperty(VARS[k], p[k]);
  s.colorScheme = dark ? "dark" : "light";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", p.bg)); // the browser's own chrome follows the page
}

export function readChoice(): { name: string; mode: Mode } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v && THEMES.some((t) => t.name === v.name) && ["system", "light", "dark"].includes(v.mode)) return v;
  } catch {}
  return { name: THEMES[0].name, mode: "system" };
}

/** On a reload the browser puts you back where you were. Here a reload starts at the top, so switch that off before the page paints. */
export const topOnReload = `(function(){try{var n=performance.getEntriesByType("navigation")[0];if(!n||n.type!=="reload")return;history.scrollRestoration="manual";if(location.hash)history.replaceState(null,"",location.pathname+location.search);var t=function(){scrollTo(0,0)};t();addEventListener("DOMContentLoaded",t);addEventListener("load",function(){t();setTimeout(t,300)});addEventListener("pageshow",t)}catch(e){}})()`;

/** Runs before first paint so a saved choice never flashes the default. Same logic as above, as a string. */
export const bootScript = `(function(){try{var T=${JSON.stringify(THEMES)},V=${JSON.stringify(VARS)};var v=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"null");if(!v)return;var t=T.find(function(x){return x.name===v.name});if(!t)return;var d=v.mode==="dark"||(v.mode==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var p=d?t.dark:t.light,s=document.documentElement.style;for(var k in V)s.setProperty(V[k],p[k]);s.colorScheme=d?"dark":"light";var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)m[i].setAttribute("content",p.bg)}catch(e){}})()`;
