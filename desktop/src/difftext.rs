//! A small line diff for the file-change cards. Output lines start with "+ ", "- " or "  ", and "…" marks skipped lines.

const CONTEXT: usize = 2;
const MAX_LINES: usize = 120;

#[derive(Clone, Copy, PartialEq)]
enum Op { Same, Add, Del }

/// Longest-common-subsequence diff of two line lists, with the shared head and tail trimmed first so edits to big
/// files stay cheap. Past ~4 million cells it gives up on matching and shows the middle as removed then added.
fn ops<'a>(a: &[&'a str], b: &[&'a str]) -> Vec<(Op, &'a str)> {
    let head = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    let tail = a[head..].iter().rev().zip(b[head..].iter().rev()).take_while(|(x, y)| x == y).count();
    let (ma, mb) = (&a[head..a.len() - tail], &b[head..b.len() - tail]);
    let mut out: Vec<(Op, &str)> = a[..head].iter().map(|l| (Op::Same, *l)).collect();
    if ma.len() * mb.len() > 4_000_000 {
        out.extend(ma.iter().map(|l| (Op::Del, *l)));
        out.extend(mb.iter().map(|l| (Op::Add, *l)));
    } else {
        let w = mb.len() + 1;
        let mut t = vec![0u32; (ma.len() + 1) * w];
        for i in (0..ma.len()).rev() {
            for j in (0..mb.len()).rev() {
                t[i * w + j] = if ma[i] == mb[j] { t[(i + 1) * w + j + 1] + 1 } else { t[(i + 1) * w + j].max(t[i * w + j + 1]) };
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < ma.len() || j < mb.len() {
            if i < ma.len() && j < mb.len() && ma[i] == mb[j] { out.push((Op::Same, ma[i])); i += 1; j += 1; }
            else if i < ma.len() && (j == mb.len() || t[(i + 1) * w + j] >= t[i * w + j + 1]) { out.push((Op::Del, ma[i])); i += 1; } // removals first, like git
            else { out.push((Op::Add, mb[j])); j += 1; }
        }
    }
    out.extend(a[a.len() - tail..].iter().map(|l| (Op::Same, *l)));
    out
}

/// The change from `before` to `after` as display lines, unchanged stretches folded to `…`. Capped so a rewrite of
/// a whole file stays small on the wire.
pub fn unified(before: &str, after: &str) -> String {
    let (a, b): (Vec<&str>, Vec<&str>) = (before.lines().collect(), after.lines().collect());
    let all = ops(&a, &b);
    let keep: Vec<bool> = (0..all.len()).map(|i| {
        let lo = i.saturating_sub(CONTEXT);
        let hi = (i + CONTEXT + 1).min(all.len());
        all[lo..hi].iter().any(|(op, _)| *op != Op::Same)
    }).collect();
    let mut out: Vec<String> = vec![];
    let mut skipped = false;
    for (i, (op, line)) in all.iter().enumerate() {
        if !keep[i] { skipped = true; continue; }
        if skipped && !out.is_empty() { out.push("…".into()); }
        skipped = false;
        out.push(format!("{}{}", match op { Op::Add => "+ ", Op::Del => "- ", Op::Same => "  " }, line));
    }
    if out.len() > MAX_LINES {
        let more = out.len() - MAX_LINES;
        out.truncate(MAX_LINES);
        out.push(format!("… {more} more lines"));
    }
    out.join("\n")
}

/// A new or removed file: every line added or removed, up to the cap.
pub fn whole(text: &str, added: bool) -> String {
    let sign = if added { "+ " } else { "- " };
    let mut v: Vec<String> = text.lines().take(60).map(|l| format!("{sign}{l}")).collect();
    let total = text.lines().count();
    if total > 60 { v.push(format!("… {} more lines", total - 60)); }
    v.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shows_only_what_changed_with_a_little_context() {
        let a = "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight";
        let b = "one\ntwo\nthree\nFOUR\nfive\nsix\nseven\neight";
        assert_eq!(unified(a, b), "  two\n  three\n- four\n+ FOUR\n  five\n  six");
        assert_eq!(unified("a\nb", "a\nb"), "");
        assert_eq!(unified("x", "x\ny"), "  x\n+ y");
        assert_eq!(whole("p\nq", true), "+ p\n+ q");
    }
}
