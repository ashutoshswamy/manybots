const { contextBridge, ipcRenderer } = require("electron");
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld("mb", {
  account: call("account"), agents: call("agents"), signin: call("signin"), signout: call("signout"),
  create: call("create"), join: call("join"), invite: call("invite"),
  prompt: call("prompt"), chat: call("chat"), stop: call("stop"),
  setAccess: call("set-access"), pickFolder: call("pick-folder"),
  update: call("update"), openRelease: call("open-release"),
  onUpdate: (fn) => ipcRenderer.on("update", (_e, u) => fn(u)),
  onLink: (fn) => ipcRenderer.on("link", (_e, url) => fn(url)),
  onEvent: (fn) => ipcRenderer.on("event", (_e, ev) => fn(ev)),
});
