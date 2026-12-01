// The interface is served by the website and may be newer than the app that loaded it. Each app exposes the version of its
// bridge (preload.js); when the interface needs more than this app has, say so instead of failing halfway through.
const NEED_BRIDGE = 3;
if ((window.mb?.bridge || 1) < NEED_BRIDGE) {
  document.body.innerHTML = '<div style="font:15px system-ui;padding:48px;max-width:460px;margin:auto;color:#ddd">This version of the interface needs a newer manybots app.<br><br><button id="get" style="font:inherit;padding:8px 16px">Get the update</button></div>';
  document.getElementById("get").onclick = () => window.mb?.openRelease?.();
  window.stop(); // later scripts must not run against a bridge that lacks their calls
}
