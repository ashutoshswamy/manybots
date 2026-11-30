import { ogImage } from "@/app/_site/og";
import { bySlug, useCases } from "@/app/_site/use-cases";

export const alt = "manybots use case";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export const generateStaticParams = () => useCases.map(({ slug }) => ({ slug }));

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const u = bySlug((await params).slug);
  return ogImage(u?.title ?? "Use cases", u?.lead ?? "manybots");
}
