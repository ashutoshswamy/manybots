const { contextBridge, ipcRenderer } = require("electron");
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a));
const names = ["boot", "agents", "set-theme", "signin", "redeem", "signout", "clear-local", "create", "join", "reopen", "close", "forget",
  "prompt", "chat", "stop", "typing", "willing", "invite", "share", "revoke-share", "control", "set-access", "pick-folder", "open-account", "update", "open-release"];

contextBridge.exposeInMainWorld("mb", {
  ...Object.fromEntries(names.map((n) => [n.replace(/-(\w)/g, (_, c) => c.toUpperCase()), call(n)])),
  onEvent: on("event"), onRoom: on("room"), onLink: on("link"), onUpdate: on("update"), onFocus: on("focus"),
});
