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

## Download

Get the latest build from the [releases page](https://github.com/ashutoshswamy/manybots/releases/latest), or from the download section of the website. Every download has a `.sha256` file next to it for checking (`shasum -a 256 -c <file>.sha256`).

### macOS (Apple silicon)

1. Download `manybots-macos-arm64.dmg`.
2. Open it and drag **manybots** onto **Applications**.
3. The app isn't notarized yet, so the first time, right-click it in Applications and choose **Open**, then confirm.

### Linux (x86_64 and arm64)

Download `manybots-linux-<arch>.deb`, then `sudo apt install ./manybots-linux-<arch>.deb`.

### Windows (x86_64)

Download `manybots-windows-x86_64-setup.exe` and run it.

### Updates

The Electron app does not self-update yet: download the new build from the releases page. (The older Rust app in `desktop/` still has its signed updater, but its builds are no longer published.)

## Releasing (maintainers)

Push a tag: `git tag vX.Y.Z && git push origin vX.Y.Z`. The `release` workflow builds the Electron app in `electron/` with electron-builder (macOS arm64 `.dmg`/`.zip`, Windows x64 NSIS setup, Linux x64 and arm64 `.deb`), stamps the tag's version into it, and uploads the files plus `.sha256`s to the GitHub release. Builds are unsigned. To build locally: `cd electron && npm ci && npm run dist`, then `sh scripts/package-electron.sh` to collect the files into `public/downloads/`.

## Get started

1. Install the app and open it.
2. Sign in. The app opens your browser and you come back signed in.
3. Start a session, pick an agent and a mode, and send invite links to your team.
