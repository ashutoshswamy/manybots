import Link from "next/link";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { List, PageHead, Section, Table } from "@/app/_site/prose";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";

const title = "Privacy policy";
const description = "What manybots collects, why, who it is shared with, how long it is kept, and how to see, export or delete it.";
export const metadata = pageMeta(title, description, "/privacy");

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage(title, description, "/privacy"), breadcrumbs([[title, "/privacy"]])]} />
      <PageHead eyebrow="Last updated 30 November 2026" title="Privacy policy." lead="manybots lets you share a live coding agent session. This page says what we collect to make that work, who sees it, how long we keep it, and how you take it back. For a plain list of what leaves your computer, read the security page." />

      <Section title="Who this covers">
        <p>This policy covers the manybots website, the desktop app, and the relay that connects them. It applies whether you use our relay or a relay someone else runs: if you use another party&apos;s relay, that party decides what is kept and for how long, and this policy does not cover them.</p>
      </Section>

      <Section title="What we collect">
        <Table caption="What manybots collects" head={["What", "Why", "Kept"]} rows={[
          ["Your account: name, email address and profile picture address, from your sign-in", "To sign you in, and to show your name and picture to the people in your sessions.", "Until you delete your data."],
          ["Computers you sign in from: a name for each, and when it was last used", "So you can see where you are signed in and sign a computer out.", "Until you delete your data."],
          ["Session content: your prompts, the agent's replies, chat messages, and who joined", "To deliver the session to everyone in it, and to build your history.", "The live log for 24 hours. The chat is saved to your history until you delete it."],
          ["Session activity: tool names and summaries, changed file paths and text diffs, usage numbers, presence", "To show the room what the agent is doing, and to draw your usage pages.", "Live activity for 24 hours. Usage counts stay with your account, without prompt text."],
          ["Usage limits you set", "To warn you as you approach them.", "Until you delete your data."],
          ["Invite and transcript links you create", "So you can see and revoke invites.", "Until you delete your data."],
        ]} />
        <p>We do not collect your project folder, your agent&apos;s logins or API keys, or anything from your computer that you did not send to a session. The app has no analytics and no crash reporting.</p>
      </Section>

      <Section title="Who sees it">
        <List items={[
          <><strong>People in your session</strong> see what the session shows: prompts, replies, chat, tool activity, changed files and who is typing. They see the name and picture on your account.</>,
          <><strong>Anyone holding a transcript link you create</strong> can read the saved chat, read-only, until the link expires (5 minutes to 24 hours, or never, as you choose) or you revoke it.</>,
          <><strong>Clerk</strong>, the service that handles sign-in, holds your account details and sign-in sessions.</>,
          <><strong>Infrastructure providers</strong> that host the relay, its database and its cache process data on our behalf in order to run the service.</>,
          <><strong>Your agent&apos;s provider</strong> (Anthropic, OpenAI or Google) receives your prompts from the agent running on your computer. That happens outside manybots and under their terms.</>,
        ]} />
        <p>We do not sell your data and we do not show advertising.</p>
      </Section>

      <Section title="Cookies and local storage">
        <List items={[
          "Sign-in cookies set by Clerk, so the site knows you are signed in.",
          "A small preference in your browser for the theme you pick. It never leaves your browser.",
        ]} />
        <p>There are no advertising or tracking cookies.</p>
      </Section>

      <Section title="Your choices">
        <List items={[
          <>Read your saved chats on <Link href="/history">History</Link>.</>,
          <>Download everything we hold about you, sign computers out, or delete your data on <Link href="/settings">Settings</Link>. Deleting removes your usage, devices and limits, and every session you started with its chat and members. Chats in other people&apos;s sessions stay with those sessions.</>,
          <>Owners can remove people and revoke invite links on <Link href="/team">Team</Link>.</>,
          "Your sign-in itself is managed from the account menu on the site. Deleting your data does not close it.",
        ]} />
      </Section>

      <Section title="Security">
        <p>Traffic between the app, the site and the relay uses TLS. Session content is not end-to-end encrypted: the relay reads it in order to deliver it. The security page describes this and the other limits in detail.</p>
      </Section>

      <Section title="Children">
        <p>manybots is built for people who work with coding agents and is not directed at children. If you believe a child has an account, tell us and we will remove it.</p>
      </Section>

      <Section title="Changes and contact">
        <p>When we change this policy in a way that matters, we will update the date at the top and say so on the site.</p>
        {CONTACT_EMAIL ? <p>Questions or requests about your data: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p> : <p>You can do most things yourself on <Link href="/settings">Settings</Link>.</p>}
      </Section>
    </>
  );
}
