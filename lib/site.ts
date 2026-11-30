import type { Metadata } from "next";

// The public address of the site, with no trailing slash. Defaults to https://manybots.online in production; override with SITE_URL: canonical links,
// Open Graph images, the sitemap and structured data all build on it.
export const SITE = (process.env.SITE_URL ?? (process.env.NODE_ENV === "production" ? "https://manybots.online" : "http://localhost:3000")).replace(/\/+$/, "");
export const SITE_NAME = "manybots";
export const TAGLINE = "Share one live Claude Code, Codex or Antigravity session with your team. Everyone watches, prompts and tags each other in one chat.";

// Shown on the security page only when set, so the page never lists an address nobody reads.
export const SECURITY_EMAIL = process.env.SECURITY_EMAIL;
// Where privacy and terms questions go. Falls back to the security address; shown only when one is set.
export const CONTACT_EMAIL = process.env.CONTACT_EMAIL ?? process.env.SECURITY_EMAIL;

/** Metadata every marketing page needs: title, description, canonical URL and social tags. The image comes from the nearest opengraph-image. */
export const pageMeta = (title: string, description: string, path: string): Metadata => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { type: "website", siteName: SITE_NAME, title: `${title} | ${SITE_NAME}`, description, url: path },
  twitter: { card: "summary_large_image", title: `${title} | ${SITE_NAME}`, description },
});
