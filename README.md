# manybots

One agent, up to six people. manybots shares a live Claude Code, Codex or Antigravity session with your team, so everyone watches the same session, chats, and proposes prompts, while the owner decides what runs.

## Features

- **Share one live session.** You plus up to five guests, six people in all.
- **Roles.** Viewers follow along and chat. Editors propose prompts, and nothing runs until the owner approves it.
- **Two ways to run.** In host mode, prompts run on the owner's computer, and guests need no agent installed. In local mode, an approved prompt runs on the editor's own machine.
- **Hand-off.** In host mode, an editor can offer to run the agent on their computer, and the owner can hand off or take it back.
- **Your own subscription.** manybots uses the Claude Code, Codex or Antigravity already signed in on the computer that runs the prompt. No API keys to enter.
- **Nothing uploaded by default.** Only the paths and text diffs of files the agent changed are shared with the room, never your project folder.
- **Live presence.** Profile photos, who is typing, and cursor markers on shared diffs.
- **Invite links.** They expire, carry a role, and can be revoked.
- **History and replay.** Chats are saved so a session can be reopened later, and the owner can share a read-only browser link.
- **Usage and team pages.** Track token use per agent with limits and alerts, and manage guests and invites from the web.
- **Self-updating.** The app checks for new signed builds and installs one only when you press Restart.

## Download

Get the latest build from the [releases page](https://github.com/ashutoshswamy/manybots/releases/latest), or from the download section of the website.

| Platform | File |
| --- | --- |
| macOS (Apple silicon) | `manybots-macos-arm64.dmg`: open it and drag manybots onto Applications. The app isn't notarized yet, so the first time, right-click it and choose Open. |
| Linux, x86_64 and arm64 | `manybots-linux-<arch>.deb` installs with apt. Or use `manybots-linux-<arch>.tar.gz`: unpack it and run `./manybots/install.sh`. |

Windows is not available yet.

Each download has a `.sha256` file next to it for checking.

## Get started

1. Install the app and open it.
2. Sign in. The app opens your browser and you come back signed in.
3. Start a session, pick an agent and a mode, and send invite links to your team.
