const $ = (id) => document.getElementById(id);
const views = ["signin", "home", "chat"];
const show = (v) => views.forEach((x) => ($(x).hidden = x !== v));
const msg = (e) => (e && e.message ? e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "") : String(e));

let session = null, last = null; // last: the open agent text node, so chunks append to it
const tools = new Map();

function line(cls, text) {
  const d = document.createElement("div");
  d.className = `msg ${cls}`; d.textContent = text;
  $("log").append(d); d.scrollIntoView({ block: "end" });
  return d;
}

function onEvent(ev) {
  if (!session) return;
  switch (ev.type) {
    case "agent": last = last?.isConnected && last.className === "msg agent" ? last : line("agent", ""); last.textContent += ev.text || ""; break;
    case "user": last = null; line("user", `${ev.who ? ev.who + ": " : ""}${ev.text || ""}`); break;
    case "chat": line("chat", `${ev.who || ""}: ${ev.text || ""}`); break;
    case "tool": {
      last = null;
      let d = tools.get(ev.id);
      if (!d) { d = document.createElement("div"); tools.set(ev.id, d); $("log").append(d); }
      d.className = `tool ${ev.status}`;
      d.textContent = `${ev.name}${ev.text ? " " + ev.text : ""}`;
      if (ev.detail) { const p = document.createElement("pre"); p.textContent = ev.detail; d.append(p); }
      d.scrollIntoView({ block: "end" }); break;
    }
    case "files": {
      const d = document.createElement("div"); d.className = "files";
      d.textContent = (ev.files || []).map((f) => `${f.kind} ${f.path}`).join("\n");
      d.style.whiteSpace = "pre-wrap"; $("log").append(d); break;
    }
    case "error": last = null; line("error", ev.text || "error"); break;
    case "gone": line("sys", "Session ended."); break;
  }
}

function openSession(s) {
  session = s; last = null; tools.clear(); $("log").textContent = "";
  $("title").textContent = `${s.agent} · ${s.role}`;
  show("chat"); $("send").text.focus();
}

async function home() {
  const a = await mb.account();
  if (!a) return show("signin");
  $("who").textContent = a.name;
  show("home");
  const st = await mb.agents();
  $("agents").replaceChildren(...Object.entries(st).map(([name, s]) => {
    const b = document.createElement("button");
    b.innerHTML = `${name}<small>${s}</small>`; b.disabled = s !== "ready";
    b.onclick = async () => { try { openSession(await mb.create(name)); } catch (e) { $("home-err").textContent = msg(e); } };
    return b;
  }));
}

$("signin-btn").onclick = async (ev) => {
  ev.target.disabled = true; $("signin-err").textContent = "";
  try { await mb.signin(); await home(); } catch (e) { $("signin-err").textContent = msg(e); }
  ev.target.disabled = false;
};
$("signout").onclick = async () => { await mb.signout(); show("signin"); };
$("join").onsubmit = async (ev) => {
  ev.preventDefault();
  try { openSession(await mb.join(ev.target.link.value)); } catch (e) { $("home-err").textContent = msg(e); }
};
$("send").onsubmit = (ev) => {
  ev.preventDefault();
  const t = ev.target.text.value.trim(); if (!t) return;
  ev.target.text.value = "";
  mb.prompt(t).catch((e) => line("error", msg(e)));
};
$("send").text.onkeydown = (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); $("send").requestSubmit(); } };
$("stop").onclick = () => mb.stop();
$("access").onchange = (ev) => mb.setAccess(ev.target.value);
$("folder").onclick = async () => { const f = await mb.pickFolder(); if (f) line("sys", `Working in ${f}`); };
$("invite").onclick = async () => { try { line("sys", `Invite (editor, 60 min): ${await mb.invite("editor", 60)}`); } catch (e) { line("error", msg(e)); } };

const showUpdate = (u) => { if (!u) return; $("update").hidden = false; $("update").firstChild.textContent = `manybots ${u.version} is available`; };
$("update-btn").onclick = () => mb.openRelease();
mb.onUpdate(showUpdate); mb.update().then(showUpdate);
mb.onEvent(onEvent);
// A manybots://join/<token> link opened from outside: join straight away when signed in.
mb.onLink(async (url) => {
  if (!url.startsWith("manybots://join/") || !(await mb.account())) return;
  try { openSession(await mb.join(url)); } catch (e) { $("home-err").textContent = msg(e); }
});
home();
