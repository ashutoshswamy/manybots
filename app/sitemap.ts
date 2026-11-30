import type { MetadataRoute } from "next";
import { useCases } from "@/app/_site/use-cases";
import { SITE } from "@/lib/site";

// Only public marketing pages. Account pages sit behind sign-in and session links are private.
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", "/security", "/compare", "/use-cases", ...useCases.map((u) => `/use-cases/${u.slug}`), "/status", "/privacy", "/terms"];
  return paths.map((p) => ({ url: SITE + (p === "/" ? "" : p), lastModified: new Date() }));
}
