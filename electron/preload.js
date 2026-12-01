const { contextBridge, ipcRenderer } = require("electron");
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a));
const names = ["boot", "agents", "agent-login", "set-theme", "signin", "signin-open", "redeem", "signout", "clear-local", "create", "join", "reopen", "close", "forget",
  "carry", "prompt", "chat", "stop", "typing", "willing", "invite", "share", "revoke-share", "control", "set-access", "update-install", "uninstall", "ui-reload", "ui-version", "set-cap", "permission-answer", "set-perm", "set-share", "live-get", "highlight", "revoke-links", "allow-tools", "pick-folder", "open-account", "update", "open-release",
  "models-options", "models-settings", "models-update", "catalog", "commands-scan", "files-root", "files-list", "files-read", "files-write",
  "git-status", "git-commit", "git-push", "undo-paths", "undo-keep", "undo-reject", "undo-last", "undo-has",
  "usage-scan", "prefs-get", "prefs-set", "budget-get", "budget-set", "prompts-get", "prompts-set", "index-get", "index-set", "attach",
  "term-open", "term-write", "term-resize", "term-close", "browser-open", "browser-preview", "browser-preview-file", "run-detect", "browser-bounds", "browser-visible", "browser-nav", "browser-close"];

contextBridge.exposeInMainWorld("mb", {
  bridge: 3, // bumped when the interface needs calls older apps lack; gate.js checks it
  ...Object.fromEntries(names.map((n) => [n.replace(/-(\w)/g, (_, c) => c.toUpperCase()), call(n)])),
  onEvent: on("event"), onRoom: on("room"), onLink: on("link"), onUpdate: on("update"), onFocus: on("focus"), onApproval: on("approval"), onSigninUrl: on("signin-url"), onLoginDone: on("agent-login-done"),
  onPermission: on("permission"), onUpdateProgress: on("update-progress"), onUiUpdate: on("ui-update"), onTermData: on("term-data"), onTermExit: on("term-exit"), onBrowser: on("browser-state"),
});
