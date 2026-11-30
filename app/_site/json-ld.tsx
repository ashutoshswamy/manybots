import { SITE, SITE_NAME } from "@/lib/site";

/** Structured data for search engines. `<` is escaped so no field can close the script tag. */
export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Breadcrumb trail for a page: [["Security", "/security"]] becomes Home > Security. */
export const breadcrumbs = (trail: [name: string, path: string][]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [[SITE_NAME, "/"], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })),
});

export const webPage = (name: string, description: string, path: string) => ({
  "@context": "https://schema.org",
  "@type": "WebPage",
  name,
  description,
  url: SITE + path,
  isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE },
});
