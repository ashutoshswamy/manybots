import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { bootScript, topOnReload } from "./_landing/theme-apply";
import { SITE, SITE_NAME, TAGLINE } from "@/lib/site";
import TabTitle from "./_landing/tab-title";

const dmSans = localFont({
  variable: "--font-dm-sans",
  display: "swap",
  src: [
    { path: "./fonts/DMSans-Regular.ttf", weight: "400" },
    { path: "./fonts/DMSans-Medium.ttf", weight: "500" },
    { path: "./fonts/DMSans-SemiBold.ttf", weight: "600" },
    { path: "./fonts/DMSans-Bold.ttf", weight: "700" },
  ],
});

// Headings only. Body and UI stay DM Sans, code and chat stay Menlo.
const bricolage = localFont({
  variable: "--font-bricolage",
  display: "swap",
  src: [{ path: "./fonts/BricolageGrotesque.ttf", weight: "200 800" }],
});

// The browser's address bar and tab strip follow the page. These are the defaults; picking a theme updates them (theme-apply.ts).
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", // cover + safe-area padding (globals.css) keeps content clear of notches and rounded corners
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#131316" }, { media: "(prefers-color-scheme: light)", color: "#fbf9fa" }],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "manybots: share one live Claude Code, Codex or Antigravity session", template: "%s | manybots" },
  description: TAGLINE,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: SITE_NAME, title: "manybots: one agent, up to six people", description: TAGLINE, url: "/" },
  twitter: { card: "summary_large_image", title: "manybots: one agent, up to six people", description: TAGLINE },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${dmSans.variable} ${bricolage.variable} h-full antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: bootScript }} /><script dangerouslySetInnerHTML={{ __html: topOnReload }} /></head>
      <body className="min-h-full bg-bg font-sans text-fg"><TabTitle />{children}</body>
    </html>
  );
}
