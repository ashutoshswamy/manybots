// Sign-in handoff over loopback (RFC 8252), same protocol as desktop/src/auth.rs.
const http = require("http");
const crypto = require("crypto");
const os = require("os");

const trim = (s) => s.trim().replace(/\/+$/, "");

/** Opens a loopback listener. Resolves { port, state, wait(back, ms) }. */
function listen() {
  const state = crypto.randomBytes(18).toString("hex");
  let done;
  const result = new Promise((r) => (done = r));
  let back = "";
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const code = u.searchParams.get("code") || "";
    const good = u.pathname === "/callback" && u.searchParams.get("state") === state
      && code.length > 0 && code.length <= 64 && /^[A-Za-z0-9_-]+$/.test(code);
    if (!good) { res.writeHead(400, { "Content-Length": 0 }).end(); return; } // strangers get nothing; the wait goes on
    res.writeHead(302, { Location: `${back}/auth/desktop?connected=${code}`, "Content-Length": 0 }).end();
    done(code);
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({
      port: server.address().port,
      state,
      async wait(backTo, ms) {
        back = trim(backTo);
        const t = setTimeout(() => done(null), ms);
        const code = await result;
        clearTimeout(t);
        setTimeout(() => server.close(), 500); // let the redirect flush
        return code;
      },
    }));
  });
}

async function exchange(server, code) {
  server = trim(server);
  const r = await fetch(`${server}/api/auth/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, device: os.hostname() || `${process.platform} computer` }),
  });
  if (!r.ok) throw new Error(await r.text());
  const j = await r.json();
  return { server, token: j.token, name: j.name, email: j.email ?? null, image: j.image ?? null };
}

/** `manybots://auth?code=XYZ` -> XYZ. Also accepts the bare code. */
function codeOf(input) {
  const t = (input || "").trim();
  if (t.startsWith("manybots://auth")) return new URLSearchParams(t.split("?")[1] || "").get("code") || null;
  return t && !/[/: ]/.test(t) ? t : null;
}

module.exports = { listen, exchange, codeOf };
