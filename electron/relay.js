// Relay client: the HTTP + SSE contract from desktop/src/api.rs.
const trim = (s) => s.trim().replace(/\/+$/, "");

async function ok(r) {
  if (!r.ok) throw new Error((await r.text()) || `HTTP ${r.status}`);
  return r.json().catch(() => ({}));
}
const jpost = (url, token, body) => fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(12000),
});

/** -> { id, mid, role, agent, mode, token } */
const create = (server, userToken, agent, mode) =>
  jpost(`${trim(server)}/api/sessions`, userToken, { agent, mode }).then(ok);

const tokenOf = (link) => link.trim().split("/").pop();

const join = (server, userToken, link, name) =>
  jpost(`${trim(server)}/api/join`, userToken, { token: tokenOf(link), name }).then(ok);

class Api {
  constructor(server, j, runId = null) {
    this.base = trim(server); this.j = j; this.sid = j.id; this.runId = runId;
  }
  post(path, body = {}) {
    if (path === "run") body = { ...body, runId: this.runId };
    return jpost(`${this.base}/api/sessions/${this.sid}/${path}`, this.j.token, body).then(ok);
  }
  send(text, chat = false) { return this.post("messages", { text, chat }); }
  run(kind, text = "") { return this.post("run", { kind, text }); }
  tool(t) { return this.post("run", { kind: "tool", id: t.id, name: t.name, text: t.summary, status: t.status, detail: t.detail }); }
  usage(usage) { return this.post("run", { kind: "usage", usage }); }
  files(files) { return this.post("run", { kind: "files", files }); }
  async invite(role, minutes) { return `manybots://join/${(await this.post("invites", { role, minutes })).token}`; }
  /** A per-prompt handle: claiming succeeds for exactly one machine. */
  async claim(id) {
    const job = new Api(this.base, this.j, id);
    await job.run("claim");
    return job;
  }

  /** SSE with Last-Event-ID resume. Calls onEvent for each event; stop() ends it. */
  events(onEvent) {
    let last = 0, stopped = false, ctl = null;
    const loop = async () => {
      while (!stopped) {
        let archived = false;
        try {
          ctl = new AbortController();
          const r = await fetch(`${this.base}/api/sessions/${this.sid}/events`, {
            headers: { authorization: `Bearer ${this.j.token}`, "Last-Event-ID": String(last) },
            signal: ctl.signal,
          });
          if ([401, 404, 410].includes(r.status)) { onEvent({ type: "gone" }); return; }
          const dec = new TextDecoder();
          let buf = "";
          for await (const chunk of r.body) {
            buf += dec.decode(chunk, { stream: true });
            let i;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              const block = buf.slice(0, i); buf = buf.slice(i + 2);
              let id = null, data = "";
              for (const l of block.split("\n")) {
                if (l.startsWith("id:")) id = Number(l.slice(3).trim());
                if (l.startsWith("data:")) data += l.slice(5).trimStart();
              }
              let ev; try { ev = JSON.parse(data); } catch { continue; }
              if (id != null && !Number.isNaN(id)) last = id;
              if (ev.type === "archive") archived = true;
              onEvent(ev);
            }
          }
        } catch { /* reconnect */ }
        if (archived) return;
        await new Promise((r) => setTimeout(r, 2000));
      }
    };
    loop();
    return () => { stopped = true; ctl?.abort(); };
  }
}

module.exports = { Api, create, join, tokenOf };
