# Changelog

## 0.1.1 - 2026-12-01

### Added
- Live permission prompts for Claude in Manual and Auto mode: Claude asks before an action and waits for Allow, Always allow or Deny in the transcript, instead of refusing and needing a resend.
- Claude's spend is capped by the CLI itself (`--max-budget-usd`) from the session's dollar limit, and it falls back to a smaller model when the chosen one is busy (switchable in Controls). Subagent output shows as its own "Subagent" rows. Codex can use a config profile.
- Agents' reasoning shows as an expandable "Thinking" row (Claude thinking blocks, Codex reasoning).
- Claude's task list (TodoWrite) shows as a checklist with done, in progress and to do.
- Image attachments are passed to Codex as images instead of as file paths.
- Intel Mac build (`manybots-macos-x64`), built on an Intel runner.
- Linux AppImage (x86_64 and arm64) that updates itself without root. The deb still updates through `pkexec`, or opens the download page.
- Automatic updates. Every release file is signed in CI with the release key (free, no Apple or Microsoft certificate). The app downloads the update, checks its sha256 and signature, installs it and restarts; if it cannot, it opens the download page.
- Run button: starts the project in the working folder (npm script, Python entry file, cargo, go) in the built-in terminal, or previews an index.html in the built-in browser.
- Modes for every agent (Manual, Edit automatically, Plan, Auto), picked from the composer or with Shift+Tab.
- Share terminal & browser: the host can show teammates a read-only view of their terminal and browser.
- Revoke all links from the share popup, not only the read-only page.
- Shiki syntax highlighting for code blocks in agent replies.
- Code blocks: Preview for html/svg in the built-in browser; `localhost:` addresses in chat and terminal open in the built-in browser, and a server started with Run opens it automatically.

### Changed
- The app keeps its data in `~/.manybots-app` and copies the Rust app's `~/.manybots` once on first run, so uninstalling one no longer removes the other's data.
- Uninstalling removes the app's local data (sign-in, session list, settings, scratch folders): the Windows uninstaller and `apt remove` do it, and macOS has an Uninstall button in the app. Upgrades keep the data.
- Chat feels instant: your message and the working state appear immediately, and buttons show a loading state so actions can't be fired twice.
- The window patches only what changed instead of rebuilding everything; typing and presence updates no longer trigger full redraws.
- The desktop interface is now served by the website at `/ui/` and loaded by the app, so a deploy reaches every install within minutes. The copy bundled in the app is the offline fallback.
- The app checks for a newer interface every 3 minutes and on focus: it reloads on its own from the home screen, and asks first when tabs are open. Open sessions are restored after a reload.
- "Agent actions" and "Plan only" settings are replaced by the modes picker.

### Fixed
- Desktop app suggested `http://localhost:3000` as the relay server when built without `MANYBOTS_SERVER`; it now defaults to https://manybots.online.
- Signing in from an installed app ignores a leftover localhost server, and sign-out resets the server field.
- Scrollbars jumping back to the top on updates.
- Tab and Enter not completing @mentions, commands and tools.

## 0.1.0
- First release.
