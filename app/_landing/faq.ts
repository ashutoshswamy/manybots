// One list feeds the questions on the page and the FAQ structured data, so they can't drift apart.
// Answers are plain text. Every claim here is something the app and relay do today.
export type Topic = "Running it" | "Privacy and safety" | "Sessions";
export const topics: Topic[] = ["Running it", "Privacy and safety", "Sessions"];
export const faq: [question: string, answer: string, topic: Topic][] = [
  ["Do my guests need an agent installed?", "Not in host mode. Their prompts run on your computer. In the other mode, everyone needs their own.", "Running it"],
  ["Whose subscription does it use?", "The person whose computer runs the prompt. manybots calls the Claude Code, Codex or Antigravity already signed in on that computer. There are no API keys to enter.", "Running it"],
  ["Is it safe to share a link?", "Invite links expire, carry a role, can be revoked, and hold at most five guests. The agent can only touch the folder you chose, and the access level is yours alone to raise. Read the security page for the full picture.", "Privacy and safety"],
  ["What leaves my computer?", "Your prompts and chat, the agent's replies, a short summary of each tool it used, the paths and text diffs of files it changed, usage numbers and who is typing. Your project folder is not uploaded, and your agent logins stay on your computer. The security page lists every item.", "Privacy and safety"],
  ["Does manybots upload my project?", "No. Only the files the agent changed in a run are described to the room: always the path, plus a text diff for small text files. Nothing else in the folder is sent.", "Privacy and safety"],
  ["Who can see my session?", "People you invite, each with the role you gave them. If you create a read-only transcript link, anyone holding that link can read the saved chat until it expires, from 5 minutes to 24 hours or never as you choose, or you revoke it.", "Privacy and safety"],
  ["How many people can join?", "You and up to five guests, six people in all.", "Sessions"],
  ["Can a guest make the agent do something I did not approve?", "No. A viewer can only chat. An editor can propose a prompt, and it waits for the owner to approve it before anything runs.", "Privacy and safety"],
  ["Are sessions saved?", "While a session is live, the relay keeps its event log for 24 hours. The chat itself (prompts, replies, messages) is also saved to your history when the relay has a database, and you can read it on the History page. You can delete it from Settings.", "Sessions"],
  ["Can I run my own relay?", "Yes. The relay is part of this project. Build the app with MANYBOTS_SERVER pointing at your own relay and nothing goes to anyone else's.", "Running it"],
  ["Which agents does it work with?", "Claude Code, Codex and Antigravity, as installed on the computer that runs the prompt.", "Running it"],
  ["Does it update itself?", "Yes. The app checks for a newer build in the background, downloads it and shows a Restart to update button. Nothing installs until you press it.", "Running it"],
  ["Is there voice or video?", "No calls. Run one next to it: manybots shares the agent session, not your voices or your screen. On macOS you can dictate a prompt by voice, which stays a text prompt.", "Running it"],
  ["Is the macOS app notarized?", "Not yet. macOS asks once the first time you open it: right-click the app and choose Open. Linux has no such step.", "Running it"],
  ["Windows and Linux?", "Linux, yes: there is a build for x86_64 and ARM. The built-in browser and voice input are macOS only for now. Windows is not available yet.", "Running it"],
  ["Is it up right now?", "The status page runs live checks of the services a session depends on.", "Sessions"],
];
