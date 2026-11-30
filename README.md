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

Get the latest build from the [releases page](https://github.com/ashutoshswamy/manybots/releases/latest), or from the download section of the website. Every download has a `.sha256` file next to it for checking (`shasum -a 256 -c <file>.sha256`).

### macOS (Apple silicon)

1. Download `manybots-macos-arm64.dmg`.
2. Open it and drag **manybots** onto **Applications**.
3. The app isn't notarized yet, so the first time, right-click it in Applications and choose **Open**, then confirm.

### Linux and Windows

Releasing soon.

### Linux build notes (x86_64 and arm64)

- **.deb:** download `manybots-linux-<arch>.deb`, then `sudo apt install ./manybots-linux-<arch>.deb`.
- **.tar.gz (self-updating):** download `manybots-linux-<arch>.tar.gz`, then `tar xzf manybots-linux-<arch>.tar.gz && ./manybots/install.sh`.

### Windows (x86_64)

Download `manybots-windows-x86_64-setup.exe` and run it. There is no auto-update on Windows yet.

### Updates

The app checks the latest GitHub release every few hours. When a newer signed build exists it downloads it in the background and shows **"manybots <version> is ready"** at the top of the window. Press **Restart to update** to swap it in, or **Later** to keep working. Updates are only installed if their signature matches the key built into the app.

## Releasing (maintainers)

Releases are built by hand and uploaded to GitHub.

1. Bump `version` in `desktop/Cargo.toml`.
2. Make a signing key once: an ed25519 private key (PEM). Put its public half, as 64 hex characters, in `RELEASE_KEY` in `desktop/src/updater.rs`. Keep the private key out of the repo.
3. On each platform, build and package:
   - macOS: `cd desktop && ./bundle.sh && cd .. && MANYBOTS_SIGNING_KEY="$(cat key.pem)" sh scripts/package-mac.sh`
   - Linux: `cd desktop && ./bundle-linux.sh && cd .. && MANYBOTS_SIGNING_KEY="$(cat key.pem)" sh scripts/package-linux.sh`
   - Windows: `scripts/package-windows.sh` after building (see the script).

   Output lands in `public/downloads/`. The build reads updates from `ashutoshswamy/manybots`; set `MANYBOTS_REPO=owner/name` to use another repo.
4. Create the release and upload everything in `public/downloads/`, including each `latest*.json` (the update manifests) and `.sha256` files:

   ```sh
   gh release create vX.Y.Z --title vX.Y.Z --generate-notes public/downloads/*
   ```

   For an existing release use `gh release upload vX.Y.Z public/downloads/* --clobber`.

## Get started

1. Install the app and open it.
2. Sign in. The app opens your browser and you come back signed in.
3. Start a session, pick an agent and a mode, and send invite links to your team.
