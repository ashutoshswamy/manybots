import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/dashboard", "/usage", "/history", "/team", "/settings", "/stats", "/auth/", "/sign-in", "/sign-up", "/watch/", "/join/"] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
