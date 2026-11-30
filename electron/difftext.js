// A small line diff for the file-change cards. Output lines start with "+ ", "- " or "  ", and "…" marks skipped lines.
// Port of desktop/src/difftext.rs.
const CONTEXT = 2, MAX_LINES = 120;

const lines = (s) => (s === "" ? [] : s.replace(/\n$/, "").split("\n"));

/** LCS diff with the shared head and tail trimmed first; past ~4M cells it shows the middle as removed then added. */
function ops(a, b) {
  let head = 0; while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0; while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const ma = a.slice(head, a.length - tail), mb = b.slice(head, b.length - tail);
  const out = a.slice(0, head).map((l) => [" ", l]);
  if (ma.length * mb.length > 4e6) { ma.forEach((l) => out.push(["-", l])); mb.forEach((l) => out.push(["+", l])); }
  else {
    const w = mb.length + 1, t = new Uint32Array((ma.length + 1) * w);
    for (let i = ma.length - 1; i >= 0; i--) for (let j = mb.length - 1; j >= 0; j--)
      t[i * w + j] = ma[i] === mb[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < ma.length || j < mb.length) {
      if (i < ma.length && j < mb.length && ma[i] === mb[j]) { out.push([" ", ma[i]]); i++; j++; }
      else if (i < ma.length && (j === mb.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push(["-", ma[i++]]); // removals first, like git
      else out.push(["+", mb[j++]]);
    }
  }
  for (const l of a.slice(a.length - tail)) out.push([" ", l]);
  return out;
}

/** The change as display lines, unchanged stretches folded to "…", capped so a rewrite stays small on the wire. */
function unified(before, after) {
  const all = ops(lines(before), lines(after));
  const keep = all.map((_, i) => all.slice(Math.max(0, i - CONTEXT), Math.min(all.length, i + CONTEXT + 1)).some(([op]) => op !== " "));
  const out = []; let skipped = false;
  all.forEach(([op, l], i) => {
    if (!keep[i]) { skipped = true; return; }
    if (skipped && out.length) out.push("…");
    skipped = false; out.push(`${op} ${l}`);
  });
  if (out.length > MAX_LINES) { const more = out.length - MAX_LINES; out.length = MAX_LINES; out.push(`… ${more} more lines`); }
  return out.join("\n");
}

/** A new or removed file: every line added or removed, up to the cap. */
function whole(text, added) {
  const all = lines(text), v = all.slice(0, 60).map((l) => `${added ? "+" : "-"} ${l}`);
  if (all.length > 60) v.push(`… ${all.length - 60} more lines`);
  return v.join("\n");
}

module.exports = { unified, whole };
