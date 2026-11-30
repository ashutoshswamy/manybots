//! Agent replies arrive as Markdown. This turns them into styled GPUI rows: headings, lists, quotes,
//! fenced code, tables and inline bold / italic / code / links, with @mentions still picked out.
use crate::theme::*;
use gpui::{div, prelude::*, px, rgb, Context, Div, ElementId, FontStyle, FontWeight, HighlightStyle, StyledText, UnderlineStyle};
use std::hash::{Hash, Hasher};

#[derive(Clone, Copy, Default, PartialEq)]
struct Flags { bold: bool, italic: bool, code: bool, link: bool }

/// Inline Markdown to plain text plus the style of each piece. Unclosed markers stay as typed (replies stream in).
fn inline(s: &str, f: Flags, out: &mut Vec<(String, Flags)>, links: &mut Vec<(usize, usize, String)>) {
    let c: Vec<char> = s.chars().collect();
    let (mut i, mut plain) = (0, String::new());
    let flush = |plain: &mut String, out: &mut Vec<(String, Flags)>| if !plain.is_empty() { out.push((std::mem::take(plain), f)); };
    let find = |from: usize, pat: &[char]| (from..c.len().saturating_sub(pat.len() - 1)).find(|&j| c[j..j + pat.len()] == *pat);
    while i < c.len() {
        let ch = c[i];
        let prev_word = i > 0 && c[i - 1].is_alphanumeric();
        if ch == '\\' && i + 1 < c.len() && c[i + 1].is_ascii_punctuation() { plain.push(c[i + 1]); i += 2; continue; }
        if ch == '`' {
            if let Some(j) = find(i + 1, &['`']).filter(|&j| j > i + 1) {
                flush(&mut plain, out);
                out.push((c[i + 1..j].iter().collect(), Flags { code: true, ..f }));
                i = j + 1; continue;
            }
        }
        if c[i..].starts_with(&['*', '*', '*']) {
            if let Some(j) = find(i + 3, &['*', '*', '*']).filter(|&j| j > i + 3) {
                flush(&mut plain, out);
                inline(&c[i + 3..j].iter().collect::<String>(), Flags { bold: true, italic: true, ..f }, out, links);
                i = j + 3; continue;
            }
        }
        if ch == '*' && c.get(i + 1) == Some(&'*') {
            if let Some(j) = find(i + 2, &['*', '*']).filter(|&j| j > i + 2) {
                flush(&mut plain, out);
                inline(&c[i + 2..j].iter().collect::<String>(), Flags { bold: true, ..f }, out, links);
                i = j + 2; continue;
            }
        }
        if (ch == '*' || (ch == '_' && !prev_word)) && c.get(i + 1).is_some_and(|n| !n.is_whitespace() && *n != ch) {
            if let Some(j) = find(i + 1, &[ch]).filter(|&j| !c[j - 1].is_whitespace() && (ch == '*' || c.get(j + 1).is_none_or(|n| !n.is_alphanumeric()))) {
                flush(&mut plain, out);
                inline(&c[i + 1..j].iter().collect::<String>(), Flags { italic: true, ..f }, out, links);
                i = j + 1; continue;
            }
        }
        if ch == '[' {
            if let Some(mid) = find(i + 1, &[']', '(']) {
                if let Some(end) = find(mid + 2, &[')']) {
                    flush(&mut plain, out);
                    let first = out.len();
                    inline(&c[i + 1..mid].iter().collect::<String>(), Flags { link: true, ..f }, out, links);
                    links.push((first, out.len(), c[mid + 2..end].iter().collect()));
                    i = end + 1; continue;
                }
            }
        }
        plain.push(ch);
        i += 1;
    }
    flush(&mut plain, out);
}

/// One line of inline Markdown as styled text. `known` and `me` pick out @mentions.
fn line(text: &str, known: &[String], me: &str) -> Div {
    let (mut segs, mut hrefs) = (vec![], vec![]);
    inline(text, Flags::default(), &mut segs, &mut hrefs);
    let plain: String = segs.iter().map(|(t, _)| t.as_str()).collect();
    // clickable: explicit [text](target) links first, then bare addresses and paths in what is left
    let starts: Vec<usize> = segs.iter().scan(0, |at, (t, _)| { let s = *at; *at += t.len(); Some(s) }).collect();
    let mut targets: Vec<(std::ops::Range<usize>, crate::links::Target)> = hrefs.iter().filter(|(a, b, _)| a < b)
        .map(|(a, b, h)| (starts[*a]..starts[*b - 1] + segs[*b - 1].0.len(), crate::links::target_of(h))).collect();
    for (r, t) in crate::links::scan(&plain) { if !targets.iter().any(|(o, _)| o.start < r.end && r.start < o.end) { targets.push((r, t)); } }
    targets.sort_by_key(|(r, _)| r.start);
    let mentions = crate::mentions(&plain, known);
    // cut at every segment edge and every mention edge so no two highlights overlap
    let mut cuts: Vec<usize> = vec![0, plain.len()];
    let mut at = 0;
    for (t, _) in &segs { at += t.len(); cuts.push(at); }
    for (r, _) in &mentions { cuts.extend([r.start, r.end]); }
    for (r, _) in &targets { cuts.extend([r.start, r.end]); }
    cuts.sort_unstable(); cuts.dedup();
    let flags_at = |pos: usize| { let mut at = 0; for (t, f) in &segs { if pos < at + t.len() { return *f; } at += t.len(); } Flags::default() };
    let mut hl = vec![];
    for w in cuts.windows(2) {
        let (a, b) = (w[0], w[1]);
        let f = flags_at(a);
        let mention = mentions.iter().find(|(r, _)| r.start <= a && b <= r.end);
        let mut st = HighlightStyle::default();
        if f.bold { st.font_weight = Some(FontWeight::BOLD); }
        if f.italic { st.font_style = Some(FontStyle::Italic); }
        if f.code { st.background_color = Some(rgb(raised()).into()); }
        if f.link || targets.iter().any(|(r, _)| r.start <= a && b <= r.end) { st.color = Some(rgb(accent()).into()); st.underline = Some(UnderlineStyle { thickness: px(1.), color: Some(rgb(accent()).into()), wavy: false }); }
        if let Some((_, who)) = mention {
            st.color = Some(rgb(accent()).into());
            st.font_weight = Some(if who.eq_ignore_ascii_case(me) { FontWeight::BOLD } else { FontWeight::MEDIUM });
        }
        if st != HighlightStyle::default() { hl.push((a..b, st)); }
    }
    let styled = StyledText::new(plain.clone()).with_highlights(hl);
    if targets.is_empty() { return div().min_w_0().text_color(rgb(fg())).child(styled); }
    let id = gpui::SharedString::from(format!("lk-{:x}", plain.bytes().fold(0u64, |h, b| h.wrapping_mul(31).wrapping_add(b as u64))));
    let ranges = targets.iter().map(|(r, _)| r.clone()).collect();
    div().min_w_0().text_color(rgb(fg())).child(gpui::InteractiveText::new(id, styled)
        .on_click(ranges, move |i, _, _| crate::links::open(targets[i].1.clone())))
}

fn bullet(gutter: String, indent: usize, body: Div) -> Div {
    div().flex().gap_2().pl(px(indent as f32 * 14.))
        .child(div().flex_none().w(px(18.)).text_color(rgb(muted())).child(gutter)).child(body.flex_1())
}

fn cells(l: &str) -> Vec<&str> { l.trim().trim_matches('|').split('|').map(str::trim).collect() }

/// A whole reply.
/// Fenced code gets a Run button that types the block into the terminal.
pub fn view(text: &str, known: &[String], me: &str, cx: &mut Context<crate::Root>) -> Div {
    let mut col = div().flex().flex_col().gap_1().min_w_0().flex_1();
    let lines: Vec<&str> = text.split('\n').collect();
    let (mut i, mut blocks) = (0, 0usize);
    while i < lines.len() {
        let l = lines[i];
        let t = l.trim_start();
        if t.starts_with("```") {
            let mut code = div().flex().flex_col().px_3().py_2().my_1().rounded(px(RADIUS)).bg(rgb(surface())).border_1().border_color(rgb(border()))
                .font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(fg()));
            i += 1;
            let mut body = vec![];
            while i < lines.len() && !lines[i].trim_start().starts_with("```") {
                code = code.child(if lines[i].is_empty() { div().h(px(8.)) } else { div().child(lines[i].to_string()) });
                body.push(lines[i]);
                i += 1;
            }
            let body = body.join("\n");
            if !body.trim().is_empty() {
                let mut h = std::collections::hash_map::DefaultHasher::new();
                (text, blocks).hash(&mut h);
                blocks += 1;
                code = code.relative().child(div().id(ElementId::Name(format!("run-{:x}", h.finish()).into())).absolute().top_1().right_1().px_2().rounded(px(4.))
                    .text_size(px(11.)).text_color(rgb(muted())).bg(rgb(raised())).cursor_pointer().hover(|s| s.text_color(rgb(fg())))
                    .child("Run").on_click(cx.listener(move |t, _, w, cx| t.run_in_terminal(&body, w, cx))));
            }
            col = col.child(code);
            i += 1; continue;
        }
        if t.starts_with('|') && lines.get(i + 1).is_some_and(|n| n.trim_start().starts_with('|') && n.contains("---")) {
            let head = cells(t);
            let mut table = div().flex().flex_col().my_1().rounded(px(RADIUS)).border_1().border_color(rgb(border())).text_size(px(12.));
            table = table.child(div().flex().gap_3().px_3().py_1().bg(rgb(surface())).font_weight(FontWeight::SEMIBOLD)
                .children(head.iter().map(|h| div().flex_1().min_w_0().child(line(h, known, me)))));
            i += 2;
            while i < lines.len() && lines[i].trim_start().starts_with('|') {
                table = table.child(div().flex().gap_3().px_3().py_1().border_t_1().border_color(rgb(border()))
                    .children(cells(lines[i]).iter().map(|c| div().flex_1().min_w_0().child(line(c, known, me)))));
                i += 1;
            }
            col = col.child(table); continue;
        }
        let indent = (l.len() - t.len()) / 2;
        let hashes = t.chars().take_while(|c| *c == '#').count();
        col = col.child(if l.is_empty() { div().h(px(6.)) }
            else if (1..=6).contains(&hashes) && t[hashes..].starts_with(' ') {
                let size = match hashes { 1 => 18., 2 => 16., _ => 14. };
                div().mt_1().text_size(px(size)).font_weight(FontWeight::BOLD).child(line(t[hashes..].trim(), known, me))
            }
            else if t == "---" || t == "***" || t == "___" { div().my_1().h(px(1.)).bg(rgb(border())) }
            else if let Some(rest) = t.strip_prefix("> ").or(t.strip_prefix(">")) {
                div().pl_3().border_l_2().border_color(rgb(border())).text_color(rgb(muted())).child(line(rest.trim_start(), known, me))
            }
            else if let Some(rest) = ["- ", "* ", "+ "].iter().find_map(|p| t.strip_prefix(p)) { bullet("•".into(), indent, line(rest, known, me)) }
            else if let Some((n, rest)) = t.split_once(". ").filter(|(n, _)| !n.is_empty() && n.len() < 4 && n.chars().all(|c| c.is_ascii_digit())) {
                bullet(format!("{n}."), indent, line(rest, known, me))
            }
            else if l.starts_with("$ ") { div().text_color(rgb(muted())).text_size(px(12.)).child(l.to_string()) }
            else { line(l, known, me) });
        i += 1;
    }
    col
}

#[cfg(test)]
mod tests {
    use super::*;

    fn flat(s: &str) -> Vec<(String, bool, bool, bool, bool)> {
        let mut v = vec![]; inline(s, Flags::default(), &mut v, &mut vec![]);
        v.into_iter().map(|(t, f)| (t, f.bold, f.italic, f.code, f.link)).collect()
    }

    #[test]
    fn inline_markup_is_stripped_and_styled() {
        assert_eq!(flat("a **b** `c` _d_ [e](http://x)"), vec![
            ("a ".into(), false, false, false, false), ("b".into(), true, false, false, false), (" ".into(), false, false, false, false),
            ("c".into(), false, false, true, false), (" ".into(), false, false, false, false), ("d".into(), false, true, false, false),
            (" ".into(), false, false, false, false), ("e".into(), false, false, false, true)]);
        assert_eq!(flat("snake_case_name and 2 * 3 * 4"), vec![("snake_case_name and 2 * 3 * 4".into(), false, false, false, false)]);
        assert_eq!(flat("**open"), vec![("**open".into(), false, false, false, false)]); // still streaming
        assert_eq!(flat("***both***").iter().map(|x| (x.1, x.2)).collect::<Vec<_>>(), vec![(true, true)]);
    }
}
