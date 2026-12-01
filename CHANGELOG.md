# Changelog

## 0.1.1 - 2026-12-01

### Added
- Modes for every agent (Manual, Edit automatically, Plan, Auto), picked from the composer or with Shift+Tab.
- Share terminal & browser: the host can show teammates a read-only view of their terminal and browser.
- Revoke all links from the share popup, not only the read-only page.
- Shiki syntax highlighting for code blocks in agent replies.
- Code blocks: Preview for html/svg in the built-in browser; `localhost:` addresses in chat and terminal open in the built-in browser, and a server started with Run opens it automatically.

### Changed
- Chat feels instant: your message and the working state appear immediately, and buttons show a loading state so actions can't be fired twice.
- The window patches only what changed instead of rebuilding everything; typing and presence updates no longer trigger full redraws.
- "Agent actions" and "Plan only" settings are replaced by the modes picker.

### Fixed
- Scrollbars jumping back to the top on updates.
- Tab and Enter not completing @mentions, commands and tools.

## 0.1.0
- First release.
