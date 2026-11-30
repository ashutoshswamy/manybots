import { ChatRow, Composer, DiffBlock, FilesCard, HINT, Log, Mention, MsgRow, Note, PeopleBar, Proposal, ToolRow, TopBar, Working, WindowFrame } from "./app-ui";
import FitWindow from "./fit-window";

// The hero's session. Everything on it is a feature of the app, shown the way the app draws it. The rows marked hidden are played in by
// motion.tsx: John Wick proposes a prompt, James Bond approves it, the agent edits a file and the room sees the change, with three teammates' cursors at work.

const hide = "hidden";

export function AppWindow() {
  return (
    <WindowFrame>
      <TopBar agent="claude" who="You run the agent" folder="manybots" online={4} usage="Usage 24%" />
      <PeopleBar people={[{ name: "James Bond", state: "watching" }, { name: "John Wick", state: "watching" }, { name: "Jason Bourne", state: "watching", hand: true }, { name: "Ethan Hunt", state: "watching" }]} />
      <Log>
        <Note data={{ "data-intro": "" }}>John Wick joined</Note>
        <MsgRow data={{ "data-intro": "" }} who="James Bond (owner)">Add rate limiting to the login route</MsgRow>
        <div data-intro><MsgRow who="Claude" agent="claude">I&apos;ll read the route first, then add a limiter in front of it.</MsgRow></div>
        <div data-intro><ToolRow name="Edit" summary="src/auth/login.ts" open diff={["- const user = await find(req.body.email)", "+ if (await limiter.hit(req.ip)) return tooMany()", "+ const user = await find(req.body.email)"]} /></div>
        <div data-intro><ToolRow data={{ "data-live": "shell" }} name="Shell" summary="npm test" state="running" /></div>
        <ChatRow data={{ "data-intro": "" }} who="Ethan Hunt" mine>
          <Mention mine>@JamesBond</Mention> is five a minute the right limit?
        </ChatRow>

        <div data-live="prop" className={hide}><Proposal who="John Wick" text="Raise the limit to ten a minute" /></div>
        <div data-live="devmsg" className={hide}><MsgRow who="John Wick">Raise the limit to ten a minute</MsgRow></div>
        <div data-live="work" className={hide}><Working agent="Claude" /></div>
        <div data-live="tool2" className={hide}><ToolRow name="Edit" summary="src/auth/limiter.ts" state="running" diff={["- const LIMIT = 5", "+ const LIMIT = 10"]} /></div>
        <div data-live="files" className={hide}><FilesCard files={[{ kind: "M", path: "src/auth/limiter.ts", review: true, diff: ["- const LIMIT = 5", "+ const LIMIT = 10"] }]} /></div>
        <div data-live="done" className={hide}><MsgRow who="Claude" agent="claude">Done. Logins are now limited to ten a minute.</MsgRow></div>
      </Log>
      <Composer agent="claude" ctx={{ used: "41.2k", max: "200k", frac: 0.206 }} hint={HINT} data />
      {/* Three teammates working in the room: John Wick proposes a prompt, James Bond (the owner) approves it and keeps the change, Jason Bourne reads the diff. */}
      {[["maya", "James Bond", "bg-accent"], ["dev", "John Wick", "bg-ok"], ["sam", "Jason Bourne", "bg-warn"]].map(([id, name, tone]) => (
        <span key={id} data-cur={id} aria-hidden className="pointer-events-none absolute left-0 top-0 z-30 opacity-0">
          <span className="absolute left-0 top-0 block size-[18px] bg-white" style={{ clipPath: "polygon(0 0, 0 82%, 22% 64%, 38% 100%, 54% 92%, 38% 58%, 70% 58%)" }} />
          <span className={`absolute left-[2px] top-[3px] block size-[14px] ${tone}`} style={{ clipPath: "polygon(0 0, 0 82%, 22% 64%, 38% 100%, 54% 92%, 38% 58%, 70% 58%)" }} />
          <span className={`absolute left-[16px] top-[16px] whitespace-nowrap rounded-[4px] px-1.5 py-px font-sans text-[10px] font-semibold text-bg ${tone}`}>{name}</span>
        </span>
      ))}
    </WindowFrame>
  );
}

export function HeroWindow() {
  return <FitWindow height={560}><AppWindow /></FitWindow>;
}

// Re-exported so other previews can draw a diff the same way.
export { DiffBlock };
