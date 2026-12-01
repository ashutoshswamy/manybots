// Agent replies arrive as Markdown. Port of desktop/src/md.rs: headings, lists, quotes, fenced code,
// tables and inline bold / italic / code / links, with @mentions picked out. Everything is escaped first.
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  /** @tags that name a known person or the agent get picked out; ones naming me are stronger. */
  function mentions(html, known, me) {
    if (!known.length) return html;
    return html.replace(/@([A-Za-z0-9_]+)/g, (m, name) => {
      const k = known.find((x) => x.toLowerCase() === name.toLowerCase());
      return k ? `<span class="mention${k.toLowerCase() === (me || "").toLowerCase() ? " me" : ""}">${m}</span>` : m;
    });
  }

  /** Web addresses and file paths in plain (already escaped) text become clickable. */
  function linkify(t) {
    return t.replace(/https?:\/\/[^\s<>"')]+|(?<![\w/.:-])(?:localhost|127\.0\.0\.1):\d+[^\s<>"')]*|(?<![\w/.:-])(?:\.{0,2}\/)?(?:[\w.-]+\/)+[\w.-]+\.\w+(?::\d+){0,2}(?![\w/])/g,
      (m) => (m.startsWith("http") ? `<a href="${m}" data-link="${m}">${m}</a>` : /^(localhost|127\.0\.0\.1):/.test(m) ? `<a href="http://${m}" data-link="http://${m}">${m}</a>` : `<a href="#" data-path="${m}">${m}</a>`));
  }

  function inline(s, known, me) {
    const codes = [], links = [];
    let t = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
      links.push(/^https?:\/\//.test(url) ? `<a href="${url}" data-link="${url}">${text}</a>` : text);
      return `\u0001${links.length - 1}\u0001`;
    });
    t = linkify(t);
    t = t.replace(/\*\*\*([^*]+)\*\*\*/g, "<b><i>$1</i></b>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<i>$2</i>").replace(/(^|[^\w])_([^_\s][^_]*?)_(?![\w])/g, "$1<i>$2</i>");
    t = mentions(t, known, me);
    return t.replace(/\u0001(\d+)\u0001/g, (_, i) => links[i]).replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  }

  // Rendering a long transcript on every frame is the slow part, so finished text is rendered once and remembered.
  // `gen` bumps when a highlighted block arrives, so remembered text that waits on it is rendered again.
  const memo = new Map(), hl = new Map(), hlWait = new Set();
  let gen = 0;
  /** Closed fenced block: highlighted html once Shiki has answered, plain until then. */
  function highlighted(lang, src) {
    const key = `${lang}\0${src}`;
    if (hl.has(key)) return hl.get(key);
    if (!hlWait.has(key) && window.md.request) {
      hlWait.add(key);
      window.md.request(lang, src).then((h) => { hl.set(key, h); if (hl.size > 300) hl.delete(hl.keys().next().value); }, () => hl.set(key, null))
        .finally(() => { hlWait.delete(key); gen++; window.md.onhl?.(); });
    }
    return null;
  }

  function render(text, known = [], me = "") {
    const key = `${gen}\0${me}\0${known.join(",")}\0${text}`;
    let out = memo.get(key);
    if (out == null) {
      out = build(text, known, me);
      memo.set(key, out); if (memo.size > 400) memo.delete(memo.keys().next().value);
    }
    return out;
  }

  function build(text, known, me) {
    const lines = String(text ?? "").split("\n");
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      const fence = l.match(/^\s*```(.*)$/);
      if (fence) {
        const body = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
        const closed = i < lines.length; i++; // an unclosed fence (still streaming) just ends the text
        const src = body.join("\n"), lang = fence[1].trim(), tok = closed && lang ? highlighted(lang.toLowerCase().split(/[\s{]/)[0], src) : null;
        const web = /^(html?|svg)$/i.test(lang);
        out.push(`<pre class="code"><span class="codebtns">${lang ? `<span class="lang">${esc(lang)}</span>` : ""}<button data-act="copy-code" data-code="${esc(src)}">Copy</button><button data-act="${web ? "preview-code" : "run-code"}" data-code="${esc(src)}">${web ? "Preview" : "Run"}</button></span><code${tok ? ' class="hl"' : ""}>${tok ?? esc(src)}</code></pre>`);
        continue;
      }
      const h = l.match(/^(#{1,6})\s+(.*)$/);
      if (h) { out.push(`<div class="h h${Math.min(h[1].length, 3)}">${inline(h[2], known, me)}</div>`); i++; continue; }
      if (/^\s*>/.test(l)) {
        const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ""));
        out.push(`<div class="quote">${inline(q.join("\n"), known, me)}</div>`); continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        const items = [];
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
          const m = lines[i++].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
          items.push(`<div class="li" style="margin-left:${Math.min(m[1].length, 8) * 6}px"><span class="bul">${/\d/.test(m[2]) ? esc(m[2]) : "•"}</span><span>${inline(m[3], known, me)}</span></div>`);
        }
        out.push(items.join("")); continue;
      }
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
        const row = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const head = row(l); i += 2; const body = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
        out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c, known, me)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c, known, me)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
        continue;
      }
      if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
      if (!l.trim()) { i++; continue; }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,6}\s|>|([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
      out.push(`<p>${inline(para.join("\n"), known, me)}</p>`);
    }
    return out.join("");
  }

  window.md = { render, esc, mentions, linkify, request: null, onhl: null };
})();
