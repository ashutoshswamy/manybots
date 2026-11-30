import Link from "next/link";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { List, PageHead, Section, Table } from "@/app/_site/prose";
import { SECURITY_EMAIL, pageMeta } from "@/lib/site";

const title = "Security and privacy";
const description = "Exactly what leaves your computer when you share an agent session with manybots, what stays on it, who can see what, and how to take your data back.";
export const metadata = pageMeta(title, description, "/security");

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage(title, description, "/security"), breadcrumbs([[title, "/security"]])]} />
      <PageHead eyebrow="Security and privacy" title="What leaves your computer, and what doesn't." lead="manybots runs a coding agent on a computer and lets other people watch and steer it. That is a lot of trust, so this page lists what is sent, where it goes and how long it stays. It describes what the app and the relay do today." />

      <Section title="The short version">
        <List items={[
          <><strong>Your project folder is not uploaded.</strong> The agent works on it locally. The room sees what the agent says and does, and a description of the files it changed.</>,
          <><strong>Your agent logins stay on your computer.</strong> manybots starts the Claude Code, Codex or Antigravity you already installed. It never asks for, or sees, their keys.</>,
          <><strong>Nobody can run anything on your computer without you.</strong> A guest&apos;s prompt waits for the owner&apos;s approval, and the agent is boxed by the access level you set.</>,
          <><strong>Session content is not end-to-end encrypted.</strong> It travels over TLS to the relay, and the relay reads it in order to deliver it. Run your own relay if that matters.</>,
        ]} />
      </Section>

      <Section title="What stays on your computer">
        <List items={[
          "Everything in your work folder that the agent did not change in this run.",
          "Your agent's own sign-in and any API keys. The agent talks to its provider directly from your computer.",
          "Your manybots sign-in token, usage totals, theme and local history, kept in ~/.manybots.",
          "Pictures you paste into the prompt box, kept under ~/.manybots/pastes so the agent can read them.",
          "The before-and-after text of files the agent changed, held in memory so you can undo a run.",
        ]} />
      </Section>

      <Section id="leaves" title="What leaves your computer">
        <p>Everything below goes to the relay, which passes it to the people in your session. Nothing is sent to anyone else.</p>
        <Table caption="Data sent to the relay" head={["What", "Details", "How long it is kept"]} rows={[
          ["Prompts and chat messages", "Each prompt up to 4,000 characters, and every chat message. Shown to everyone in the session.", "Live log for 24 hours. The chat is also saved to the owner's and each member's history until they delete it."],
          ["The agent's replies", "The text the agent writes, streamed in chunks.", "Same as prompts."],
          ["Tool activity", "The name of each tool the agent used, a one-line summary, and up to 4,000 characters of detail, such as a command or a path.", "Live log for 24 hours. Not saved to history."],
          ["Changed files", "The path of every file the agent changed (up to 200). For up to 12 of them, a text diff, only for text files under 64 KB, cut to 8,000 characters each.", "Live log for 24 hours. Not saved to history."],
          ["Usage numbers", "Tokens in and out, cost where the agent reports it, model name, run time and how full the context is, plus any usage limits the agent reports.", "Counts are kept with your account to draw the dashboard. They hold no prompt text, only its length."],
          ["Presence", "Your name, whether you are typing, whether you are willing to run other people's prompts, and the file and line your cursor is on.", "Seconds, then gone."],
          ["What your agent can do", "Slash commands, tool names, plugin names and versions, connected MCP server names and status, and the access level.", "Live log for 24 hours."],
          ["You", "Your name, email and profile picture address from your sign-in, and a name for each computer you sign in from.", "Until you delete your data."],
        ]} />
        <p>The app has no analytics and no crash reporting. The only other network request it makes on its own is fetching your profile picture from Clerk, the service that handles sign-in.</p>
        <p>Two things happen outside manybots and are governed by their own terms: your agent sends your prompts and the files it reads to its provider (Anthropic, OpenAI or Google), and, if you use voice input, macOS speech recognition may process audio on Apple&apos;s servers when on-device recognition is not available for your language. manybots asks for on-device recognition first.</p>
      </Section>

      <Section title="Who can do what">
        <Table caption="Roles" head={["Role", "Can", "Cannot"]} rows={[
          ["Owner", "Run the agent, approve or reject prompts, hand the run to an editor, create invites, remove people.", "Be removed by a guest."],
          ["Editor", "Read everything, chat, and propose prompts for the owner to approve.", "Run anything unapproved, change the access level, invite people."],
          ["Viewer", "Read everything and chat.", "Propose prompts."],
          ["Transcript link holder", "Read the saved chat, read-only, until the link expires or you revoke it.", "Join, chat, or see tool activity and diffs."],
        ]} />
      </Section>

      <Section title="What the agent can touch">
        <p>The person whose computer runs the prompt chooses the box. Guests cannot widen it.</p>
        <List items={[
          <><strong>Files</strong> (the default): work inside the work folder only, with no web access. Where the agent can run commands, they run in its own sandbox, limited to that folder.</>,
          <><strong>Web:</strong> the same, plus web access.</>,
          <><strong>Everything:</strong> the agent&apos;s own safety checks are switched off, including running commands anywhere on the computer. Use it only on a machine and a folder you would let the agent loose in.</>,
        ]} />
        <p>Plan mode makes the agent read-only. The app has a test, run by hand against Claude Code and Codex, that checks a command cannot write outside the work folder at the Files level. Do not put secrets in prompts or in files the agent will read: they go to the agent&apos;s provider and may show up in chat.</p>
      </Section>

      <Section title="Links and sign-ins">
        <List items={[
          "Invite links expire, from five minutes to a day, or none (an hour unless you pick), carry one role, and let in at most five guests. The owner can revoke one at any time from the Team page.",
          "Transcript links are read-only and expire after 5 minutes to 24 hours, or never, as you choose (an hour unless you pick). A link with no expiry works until you revoke it, or until the session ends, 24 hours after it starts. The owner can revoke one at any time.",
          "Signing in to the app gives that computer a token that lasts 30 days. You can sign any computer out from Settings. That stops it starting or joining sessions. A session it already joined runs until it ends, at most 24 hours, unless the owner removes the person.",
          "Removing someone from a session takes effect on their next action.",
        ]} />
      </Section>

      <Section title="Your controls">
        <List items={[
          <>Read your saved chats on <Link href="/history">History</Link>.</>,
          <>See and sign out computers, download everything we hold about you as JSON, or delete it on <Link href="/settings">Settings</Link>. Deleting removes your usage, devices and limits, and every session you started with its chat and members.</>,
          <>Remove people and revoke links on <Link href="/team">Team</Link>.</>,
          <>Run your own relay: build the app with <code className="font-mono text-fg">MANYBOTS_SERVER</code> set to it, and nothing goes to ours.</>,
        ]} />
      </Section>

      <Section title="Limits, stated plainly">
        <List items={[
          "No end-to-end encryption between session members. The relay can read session content.",
          "The macOS app is not notarized yet. macOS asks you to confirm the first time you open it.",
          "A saved chat is readable by everyone who was a member of that session.",
        ]} />
        {SECURITY_EMAIL && <p>Found a vulnerability? Email <a href={`mailto:${SECURITY_EMAIL}`}>{SECURITY_EMAIL}</a>.</p>}
      </Section>
    </>
  );
}
