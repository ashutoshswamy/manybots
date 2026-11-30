import Link from "next/link";
import { JsonLd, breadcrumbs, webPage } from "@/app/_site/json-ld";
import { List, PageHead, Section, Table } from "@/app/_site/prose";
import { pageMeta } from "@/lib/site";

const title = "manybots compared with screen share and pair tools";
const description = "When to share a screen, when to use an editor pair tool, and when to share the agent session itself. An honest comparison for people working with Claude Code, Codex or Antigravity.";
export const metadata = pageMeta("Compared with screen share and pair tools", description, "/compare");

export default function Page() {
  return (
    <>
      <JsonLd data={[webPage(title, description, "/compare"), breadcrumbs([["Compare", "/compare"]])]} />
      <PageHead eyebrow="Compare" title="Screen share, pair tools, or the session itself." lead="All three let someone else follow your work. They differ in what is shared, who can steer, and what leaves your machine. Each fits some jobs better than the others." />

      <Section title="At a glance">
        <p>&ldquo;Screen share&rdquo; means sharing your display in a video call. &ldquo;Pair tools&rdquo; means sharing an editor or a coding session, for example through an editor extension or a dedicated pairing app. Products in each group differ, so the middle column describes what is typical.</p>
        <Table caption="Screen share, pair tools and manybots compared" head={["", "Screen share", "Pair tools", "manybots"]} rows={[
          ["What is shared", "Pixels of your screen.", "An editor, files and often a terminal.", "One agent session: the chat, what the agent did, and the files it changed."],
          ["Who can steer", "You, unless you hand over remote control.", "Usually everyone typing in the shared editor.", "The owner. Editors propose prompts, and the owner approves them."],
          ["Built for AI agents", "No. Viewers see a terminal scroll past.", "Mostly not. The agent is one more thing in the editor.", "Yes. Prompts, replies, tool use and diffs are first-class."],
          ["What viewers can do", "Watch and talk.", "Edit, navigate, follow your cursor.", "Read, chat, tag each other, and propose prompts."],
          ["What leaves your machine", "A video stream of everything on the shared screen.", "Edits and often file contents, through a service.", "Prompts, replies, tool summaries, and diffs of changed files. Not your folder or your screen."],
          ["Voice and video", "Yes, that is the product.", "Varies. Some include it.", "No. Use a call next to it."],
          ["Record and replay", "Only if you record the call.", "Varies.", "The chat is saved to a history you can reread and delete."],
          ["Guests need installs", "Usually a call app.", "Usually an editor or an app.", "The app. In host mode no agent or subscription."],
        ]} />
      </Section>

      <Section title="Why not just share a screen?">
        <List items={[
          "An agent session is mostly text arriving over minutes. A video of it is heavy, hard to read on a small screen, and you cannot scroll back to a message you missed.",
          "Everything on your display is in the stream: notifications, other windows, the tab you forgot to close. Sharing a window helps, but only if you pick well every time.",
          "Viewers cannot take part without asking you to type for them. In manybots a teammate proposes a prompt and you approve it with a click.",
        ]} />
      </Section>

      <Section title="Why not a pair tool?">
        <p>Pair tools are good when two people are editing the same code at the same time. An agent changes the work: the question is less &ldquo;who types&rdquo; and more &ldquo;what do we ask next, and do we accept this change&rdquo;. manybots puts that conversation in one place, with one person accountable for what runs.</p>
        <List items={[
          "The agent runs on one computer, with one subscription, in one folder. There is no merge of two people's edits to reason about.",
          "Guests do not get your files. They get the chat and the diffs the agent produced.",
          "Access is a dial you set (files, web, everything), not a side effect of who joined.",
        ]} />
      </Section>

      <Section title="When something else is the better tool">
        <List items={[
          "You need to talk and see faces: use a call. manybots has no voice or video, and works well beside one.",
          "Two people need to type into the same file at once: use a pair tool.",
          "You are showing something that is not an agent session, such as a design, a dashboard or a demo: share the screen.",
          "You are on Windows: manybots runs on macOS for now, with Windows and Linux releasing soon.",
        ]} />
        <p>See how teams use it for <Link href="/use-cases/teaching">teaching</Link>, <Link href="/use-cases/pair-programming">pair programming</Link> and <Link href="/use-cases/incident-response">incident response</Link>, or read exactly <Link href="/security#leaves">what leaves your computer</Link>.</p>
      </Section>
    </>
  );
}
