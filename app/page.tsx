import Motion from "./_landing/motion";
import { JsonLd } from "./_site/json-ld";
import { faq } from "./_landing/faq";
import { SITE, SITE_NAME, TAGLINE } from "@/lib/site";
import { Access, Download, Faq, Footer, Hero, How, Modes, More, Nav, Panels, Proof, Watch, Workspace } from "./_landing/sections";

const jsonLd = [
  { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: SITE },
  { "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: SITE, logo: `${SITE}/logo.svg` },
  {
    "@context": "https://schema.org", "@type": "SoftwareApplication", name: SITE_NAME, description: TAGLINE, url: SITE,
    applicationCategory: "DeveloperApplication", operatingSystem: "macOS, Windows, Linux",
  },
  {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
  },
];

export default function Home() {
  return (
    <Motion>
      <JsonLd data={jsonLd} />
      <Nav />
      <main>
        <Hero />
        <How />
        <Modes />
        <Watch />
        <Access />
        <Panels />
        <Workspace />
        <More />
        <Proof />
        <Download />
        <Faq />
      </main>
      <Footer />
    </Motion>
  );
}
