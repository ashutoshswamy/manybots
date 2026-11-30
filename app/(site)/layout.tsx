import type { Metadata } from "next";
import Motion from "@/app/_landing/motion";
import { Footer, Nav } from "@/app/_landing/sections";

export const metadata: Metadata = { title: { template: "%s | manybots", default: "manybots" } };

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <Motion>
      <Nav />
      <main>{children}</main>
      <Footer />
    </Motion>
  );
}
