import Link from "next/link";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { List, PageHead, Section } from "@/app/_site/prose";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";

const title = "Terms of service";
const description = "The rules for using manybots: your account, what you share, what the agent can do on your computer, and what we promise in return.";
export const metadata = pageMeta(title, description, "/terms");

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage(title, description, "/terms"), breadcrumbs([[title, "/terms"]])]} />
      <PageHead eyebrow="Last updated 30 November 2026" title="Terms of service." lead="These are the rules for using manybots. They are written to be read. By creating an account or using the app or the site, you agree to them." />

      <Section title="What manybots is">
        <p>manybots is a desktop app for macOS (Windows and Linux releasing soon), a website and a relay that let you share one live Claude Code, Codex or Antigravity session with other people. It does not provide those agents. You bring your own, on your own subscription, and their providers&apos; terms apply to that use.</p>
      </Section>

      <Section title="Your account">
        <List items={[
          "You sign in with an account managed by Clerk. Keep it secure, and tell us if you think someone else has used it.",
          "You are responsible for what happens under your account, including on computers you have signed in from. You can sign any computer out from Settings.",
          "You must be old enough to form a binding agreement where you live.",
        ]} />
      </Section>

      <Section title="Hosting and joining sessions">
        <List items={[
          <><strong>If you host,</strong> prompts you approve run on your computer, on your subscription, with the access level you choose. You decide what the agent can touch. Read <Link href="/security">the security page</Link> before widening it.</>,
          <><strong>If you join,</strong> you may propose or send prompts only as far as your role allows. The host decides what runs.</>,
          "Share invite and transcript links only with people you trust. Anyone holding one can use it until it expires or you revoke it.",
          "Do not put secrets, credentials or other people's private data in prompts, chat or files the agent will read. They are sent to the people in the session and to your agent's provider.",
        ]} />
      </Section>

      <Section title="Your content">
        <p>You keep ownership of what you put into manybots: your prompts, the agent&apos;s output you receive, your chat and your code. You give us permission to store, process and show that content to the people in your session, and to the holders of transcript links you create, only as needed to run the service.</p>
        <p>You are responsible for having the right to share what you share, including code that belongs to an employer or a client.</p>
      </Section>

      <Section title="What you agree not to do">
        <List items={[
          "Break the law, or use manybots to harm others.",
          "Use it to attack, probe or disrupt the service or other people's computers.",
          "Share access in a way that evades the limits on guests, roles or invites.",
          "Use someone else's account, or invite people into a session to run code on their machine without their knowledge.",
          "Scrape or copy other people's data from the service.",
        ]} />
      </Section>

      <Section title="The agent and what it does">
        <p>Coding agents can read, change and delete files, and at the highest access level run any command. Their output can be wrong. You are responsible for reviewing changes before you rely on them, for keeping backups, and for the access level you choose. The app can undo a run&apos;s file changes while it is open, but that is a convenience, not a backup.</p>
      </Section>

      <Section title="The service">
        <List items={[
          "We may change, pause or retire features. We will try to give notice of changes that matter.",
          "Live sessions last up to 24 hours. Do not rely on the relay to keep anything beyond your saved history.",
          "The macOS app is not notarized yet, and macOS asks you to confirm the first time you open it.",
          <>Current availability is shown on the <Link href="/status">status page</Link>. We do not promise uninterrupted service.</>,
        ]} />
      </Section>

      <Section title="Ending things">
        <p>You can stop using manybots at any time and delete your data from <Link href="/settings">Settings</Link>. We may suspend or end access if you break these terms or put the service or other people at risk. When your data is deleted, it is removed as the privacy policy describes.</p>
      </Section>

      <Section title="No warranty, and limits on liability">
        <p>manybots is provided as it is, without warranties of any kind, including fitness for a particular purpose. To the extent the law allows, we are not liable for indirect or consequential losses, for lost data or profits, or for anything an agent does on your computer or in your repositories. Nothing here limits liability that cannot be limited by law.</p>
      </Section>

      <Section title="Changes and contact">
        <p>When we change these terms in a way that matters, we will update the date at the top and say so on the site. Continuing to use manybots after that means you accept the change. The <Link href="/privacy">privacy policy</Link> forms part of these terms.</p>
        {CONTACT_EMAIL && <p>Questions about these terms: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>}
      </Section>
    </>
  );
}
