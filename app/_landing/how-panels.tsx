// The app screens the "Start, share, work together" stage cycles through. The first two come from start-panel.tsx and the share menu.
import { ChatRow, Composer, HINT, Log, Mention, MsgRow, Note, PeopleBar, ToolRow, TopBar, WindowFrame } from "./app-ui";
import FitWindow from "./fit-window";
import { InvitePreview } from "./visuals";
import { StartPanel } from "./start-panel";

export const SharePanel = () => <div className="grid h-full place-items-center rounded-ui bg-black/30"><InvitePreview copied /></div>;

export function ChatPanel() {
  return (
    <FitWindow height={640}>
      <WindowFrame className="!shadow-none">
        <TopBar agent="claude" who="You run the agent" folder="manybots" online={3} usage="Usage 12%" />
        <PeopleBar people={[{ name: "James Bond", state: "watching" }, { name: "John Wick", state: "typing" }, { name: "Ethan Hunt", state: "watching" }]} />
        <Log>
          <Note>Ethan Hunt joined</Note>
          <MsgRow who="James Bond (owner)">Add rate limiting to the login route</MsgRow>
          <MsgRow who="Claude" agent="claude">I&apos;ll read the route first, then add a limiter in front of it.</MsgRow>
          <ToolRow name="Read" summary="src/auth/login.ts" />
          <ToolRow name="Edit" summary="src/auth/login.ts" open diff={["- const user = await find(req.body.email)", "+ if (await limiter.hit(req.ip)) return tooMany()", "+ const user = await find(req.body.email)"]} />
          <ToolRow name="Shell" summary="npm test" />
          <ChatRow who="Ethan Hunt" mine><Mention mine>@JamesBond</Mention> is five a minute the right limit?</ChatRow>
        </Log>
        <Composer agent="claude" ctx={{ used: "12.1k", max: "200k", frac: 0.06 }} hint={HINT} />
      </WindowFrame>
    </FitWindow>
  );
}

export { StartPanel };
