//! A file tree and a small text editor for the working folder. The editor is a monospace grid like the terminal:
//! lines of text, one cursor, no selection. Enough to open a file, fix it and save without leaving the app.
use crate::theme::*;
use crate::Root;
use gpui::{div, Focusable, prelude::*, px, rgb, App, Bounds, ClipboardItem, Context, FontWeight, HighlightStyle, KeyDownEvent, Pixels, SharedString, StyledText, Window};
use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::rc::Rc;

const CELL_W: f32 = crate::terminal::CELL_W;
const CELL_H: f32 = crate::terminal::CELL_H;
const TREE_W: f32 = 200.;
const MAX_BYTES: u64 = 1_000_000;
const SKIP: [&str; 4] = [".git", "node_modules", "target", ".DS_Store"];

#[derive(Clone)]
struct Node { name: String, path: PathBuf, dir: bool }

#[derive(Default)]
pub struct Files {
    pub open: bool,
    root: Option<PathBuf>,
    expanded: HashSet<PathBuf>,
    cache: HashMap<PathBuf, Vec<Node>>,
    pub ed: Option<Editor>,
}

pub struct Editor {
    path: PathBuf,
    lines: Vec<String>,
    row: usize,
    col: usize, // in characters
    top: usize,
    left: usize,
    follow: bool, // scroll to the cursor on the next draw
    dirty: bool,
    discard: bool, // Close was pressed once with unsaved changes
    msg: String,
    area: Rc<Cell<Bounds<Pixels>>>, // where the text is drawn, for turning a click into a row and column
}

fn list(dir: &Path) -> Vec<Node> {
    let mut v: Vec<Node> = std::fs::read_dir(dir).into_iter().flatten().flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            (!SKIP.contains(&name.as_str())).then(|| Node { dir: e.path().is_dir(), name, path: e.path() })
        }).collect();
    v.sort_by_key(|n| (!n.dir, n.name.to_lowercase()));
    v
}

impl Files {
    fn toggle(&mut self, dir: &Path) {
        if !self.expanded.remove(dir) {
            self.cache.entry(dir.to_path_buf()).or_insert_with(|| list(dir));
            self.expanded.insert(dir.to_path_buf());
        }
    }

    fn flatten(&self, dir: &Path, depth: usize, out: &mut Vec<(Node, usize)>) {
        for n in self.cache.get(dir).into_iter().flatten() {
            out.push((n.clone(), depth));
            if n.dir && self.expanded.contains(&n.path) { self.flatten(&n.path, depth + 1, out); }
        }
    }

    /// Follow the working folder: a new folder starts a fresh tree.
    fn sync(&mut self, root: Option<PathBuf>) {
        if root != self.root {
            *self = Files { open: self.open, ..Default::default() };
            if let Some(r) = &root { self.cache.insert(r.clone(), list(r)); }
            self.root = root;
        }
    }

    fn refresh(&mut self) {
        let dirs: Vec<PathBuf> = self.cache.keys().cloned().collect();
        for d in dirs { self.cache.insert(d.clone(), list(&d)); }
    }
}

impl Editor {
    fn load(path: &Path) -> Result<Self, String> {
        if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > MAX_BYTES { return Err("That file is too big to edit here (over 1 MB).".into()); }
        let text = std::fs::read_to_string(path).map_err(|_| "That is not a text file.".to_string())?;
        let mut lines: Vec<String> = text.replace("\r\n", "\n").split('\n').map(String::from).collect();
        if lines.is_empty() { lines.push(String::new()); }
        Ok(Self { path: path.to_path_buf(), lines, row: 0, col: 0, top: 0, left: 0, follow: false, dirty: false, discard: false, msg: String::new(), area: Default::default() })
    }

    fn len(&self, r: usize) -> usize { self.lines[r].chars().count() }

    fn byte(&self, r: usize, c: usize) -> usize { self.lines[r].char_indices().nth(c).map_or(self.lines[r].len(), |(b, _)| b) }

    fn insert(&mut self, text: &str) {
        for (n, part) in text.replace("\r\n", "\n").replace('\r', "\n").split('\n').enumerate() {
            if n > 0 {
                let at = self.byte(self.row, self.col);
                let rest = self.lines[self.row].split_off(at);
                self.row += 1;
                self.lines.insert(self.row, rest);
                self.col = 0;
            }
            let b = self.byte(self.row, self.col);
            self.lines[self.row].insert_str(b, part);
            self.col += part.chars().count();
        }
        self.dirty = true;
    }

    fn backspace(&mut self) {
        if self.col > 0 {
            let b = self.byte(self.row, self.col - 1);
            self.lines[self.row].remove(b);
            self.col -= 1;
        } else if self.row > 0 {
            let l = self.lines.remove(self.row);
            self.row -= 1;
            self.col = self.len(self.row);
            self.lines[self.row].push_str(&l);
        } else { return; }
        self.dirty = true;
    }

    fn delete(&mut self) {
        if self.col < self.len(self.row) {
            let b = self.byte(self.row, self.col);
            self.lines[self.row].remove(b);
        } else if self.row + 1 < self.lines.len() {
            let l = self.lines.remove(self.row + 1);
            self.lines[self.row].push_str(&l);
        } else { return; }
        self.dirty = true;
    }

    fn goto(&mut self, row: usize, col: usize) {
        self.row = row.min(self.lines.len() - 1);
        self.col = col.min(self.len(self.row));
        self.follow = true;
    }

    fn save(&mut self) {
        self.msg = match std::fs::write(&self.path, self.lines.join("\n")) {
            Ok(()) => { self.dirty = false; "Saved".into() }
            Err(e) => format!("Could not save: {e}"),
        };
    }

    fn key(&mut self, e: &KeyDownEvent, cx: &mut App) {
        let (k, m) = (&e.keystroke, &e.keystroke.modifiers);
        self.msg.clear();
        self.discard = false;
        let (r, c) = (self.row, self.col);
        match k.key.as_str() {
            "s" if m.secondary() => self.save(),
            "v" if m.secondary() => if let Some(t) = cx.read_from_clipboard().and_then(|c| c.text()) { self.insert(&t); },
            "c" if m.secondary() => cx.write_to_clipboard(ClipboardItem::new_string(self.lines[r].clone())), // no selection yet: copies the line
            "left" if m.secondary() => self.goto(r, 0),
            "right" if m.secondary() => self.goto(r, usize::MAX),
            "up" if m.secondary() => self.goto(0, c),
            "down" if m.secondary() => self.goto(usize::MAX, c),
            _ if m.platform || m.control => {}
            "left" => if c > 0 { self.goto(r, c - 1) } else if r > 0 { self.goto(r - 1, usize::MAX) },
            "right" => if c < self.len(r) { self.goto(r, c + 1) } else if r + 1 < self.lines.len() { self.goto(r + 1, 0) },
            "up" => self.goto(r.saturating_sub(1), c),
            "down" => self.goto(r + 1, c),
            "home" => self.goto(r, 0),
            "end" => self.goto(r, usize::MAX),
            "pageup" => self.goto(r.saturating_sub(20), c),
            "pagedown" => self.goto(r + 20, c),
            "enter" => { self.insert("\n"); self.follow = true }
            "backspace" => { self.backspace(); self.follow = true }
            "delete" => { self.delete(); self.follow = true }
            "tab" => { self.insert("    "); self.follow = true }
            "escape" => {}
            _ => if let Some(t) = k.key_char.as_ref() { self.insert(t); self.follow = true },
        }
    }

    /// The visible lines as styled text, with the cursor drawn as an inverted cell.
    fn rows(&mut self, rows: usize, cols: usize) -> Vec<gpui::Div> {
        if self.follow {
            self.follow = false;
            if self.row < self.top { self.top = self.row } else if self.row >= self.top + rows { self.top = self.row + 1 - rows }
            if self.col < self.left { self.left = self.col } else if self.col >= self.left + cols { self.left = self.col + 1 - cols }
        }
        self.top = self.top.min(self.lines.len().saturating_sub(1));
        (self.top..(self.top + rows).min(self.lines.len())).map(|r| {
            let mut text: String = self.lines[r].chars().skip(self.left).take(cols).collect();
            let mut hl = vec![];
            if r == self.row && self.col >= self.left {
                let at = self.col - self.left;
                let n = text.chars().count();
                if at >= n { text.push_str(&" ".repeat(at - n + 1)); }
                let b = text.char_indices().nth(at).map_or(text.len(), |(b, _)| b);
                let end = text[b..].chars().next().map_or(b, |ch| b + ch.len_utf8());
                hl.push((b..end, HighlightStyle { background_color: Some(rgb(accent()).into()), color: Some(rgb(on_accent()).into()), font_weight: Some(FontWeight::NORMAL), ..Default::default() }));
            }
            if text.is_empty() { text.push(' '); }
            div().h(px(CELL_H)).flex_none().whitespace_nowrap().child(StyledText::new(text).with_highlights(hl))
        }).collect()
    }
}

impl Root {
    pub(crate) fn toggle_files(&mut self, cx: &mut Context<Self>) {
        self.files.open = !self.files.open;
        cx.notify();
    }

    fn open_file(&mut self, path: &Path, window: &mut Window, cx: &mut Context<Self>) {
        if self.files.ed.as_ref().is_some_and(|e| e.dirty && !e.discard && e.path != path) {
            if let Some(e) = &mut self.files.ed { e.msg = "Save or close this file first".into(); }
            return cx.notify();
        }
        match Editor::load(path) {
            Ok(e) => { self.files.ed = Some(e); window.focus(&self.edit_focus); }
            Err(m) => self.err = m,
        }
        cx.notify();
    }

    /// Tree on the left and, once a file is open, the editor beside it. None while the panel is closed.
    pub(crate) fn files_panel(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<gpui::Div> {
        if !self.files.open { return None; }
        let root = self.folder.lock().unwrap().clone();
        self.files.sync(root.clone());
        let vp = window.viewport_size();
        let (vw, vh) = (f32::from(vp.width), f32::from(vp.height));

        let mut tree = div().id("files-tree").w(px(TREE_W)).flex_none().h_full().overflow_y_scroll().flex().flex_col().py_2().border_r_1().border_color(rgb(border())).bg(rgb(surface())).text_size(px(12.));
        match &root {
            None => tree = tree.child(div().p_3().flex().flex_col().gap_2().text_color(rgb(muted())).child("Pick the folder the agent works in.")
                .child(crate::quiet("files-pick", "Choose folder").on_click(cx.listener(|t, _, _, cx| t.choose_folder(cx))))),
            Some(root) => {
                let mut rows = vec![];
                self.files.flatten(root, 0, &mut rows);
                tree = tree.child(div().px_3().pb_1().flex().items_center().justify_between().text_color(rgb(muted()))
                    .child(div().truncate().child(root.file_name().map_or(String::new(), |n| n.to_string_lossy().to_string())))
                    .child(div().id("files-refresh").px_1().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised()))).child("↻")
                        .on_click(cx.listener(|t, _, _, cx| { t.files.refresh(); cx.notify(); }))));
                for (i, (n, depth)) in rows.into_iter().enumerate() {
                    let on = self.files.ed.as_ref().is_some_and(|e| e.path == n.path);
                    let mark = if !n.dir { "  " } else if self.files.expanded.contains(&n.path) { "▾ " } else { "▸ " };
                    let path = n.path.clone();
                    tree = tree.child(div().id(SharedString::from(format!("ftree-{i}"))).h(px(22.)).flex_none().pl(px(12. + depth as f32 * 12.)).pr_2().flex().items_center().cursor_pointer().truncate()
                        .text_color(rgb(if on { fg() } else { muted() })).when(on, |d| d.bg(rgb(raised()))).hover(|s| s.bg(rgb(raised())))
                        .child(format!("{mark}{}", n.name))
                        .on_click(cx.listener(move |t, _, w, cx| if path.is_dir() { t.files.toggle(&path); cx.notify() } else { t.open_file(&path, w, cx) })));
                }
            }
        }

        let mut panel = div().flex().flex_none().h_full().child(tree);
        if self.files.ed.is_some() {
            let w = (vw * 0.42).clamp(340., 700.);
            let (cols, rows) = (((w - 32.) / CELL_W) as usize, ((vh - 52. - 40. - 16.) / CELL_H) as usize);
            let focus = self.edit_focus.clone();
            let ed = self.files.ed.as_mut().unwrap();
            let name = ed.path.file_name().map_or(String::new(), |n| n.to_string_lossy().to_string());
            let lines = ed.rows(rows.max(1), cols.max(10));
            let area = ed.area.clone();
            let header = div().h(px(40.)).flex_none().px_3().flex().items_center().gap_2().border_b_1().border_color(rgb(border())).text_size(px(12.))
                .child(div().flex_1().min_w_0().truncate().font_weight(FontWeight::SEMIBOLD).child(format!("{name}{}", if ed.dirty { " •" } else { "" })))
                .child(div().text_color(rgb(muted())).child(ed.msg.clone()))
                .child(crate::quiet("edit-save", "Save").on_click(cx.listener(|t, _, _, cx| { if let Some(e) = &mut t.files.ed { e.save(); } cx.notify(); })))
                .child(crate::quiet("edit-close", "Close").on_click(cx.listener(|t, _, w, cx| {
                    if t.files.ed.as_ref().is_some_and(|e| e.dirty && !e.discard) {
                        if let Some(e) = &mut t.files.ed { e.msg = "Unsaved: Save first, or press Close again".into(); e.discard = true; }
                    } else { t.files.ed = None; let h = t.prompt.focus_handle(cx); w.focus(&h); }
                    cx.notify();
                })));
            panel = panel.child(div().w(px(w)).h_full().flex_none().flex().flex_col().border_r_1().border_color(rgb(border())).bg(rgb(bg())).child(header)
                .child(div().id("editor").track_focus(&focus).flex_1().min_h_0().px_4().py_2().overflow_hidden().relative().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(fg()))
                    .on_key_down(cx.listener(|t, e: &KeyDownEvent, _, cx| { cx.stop_propagation(); if let Some(ed) = &mut t.files.ed { ed.key(e, cx); } cx.notify(); }))
                    .on_mouse_down(gpui::MouseButton::Left, cx.listener(|t, e: &gpui::MouseDownEvent, w, cx| {
                        w.focus(&t.edit_focus);
                        if let Some(ed) = &mut t.files.ed {
                            let b = ed.area.get();
                            let row = ed.top + ((f32::from(e.position.y - b.origin.y) - 8.) / CELL_H).max(0.) as usize;
                            let col = ed.left + ((f32::from(e.position.x - b.origin.x) - 16.) / CELL_W).round().max(0.) as usize;
                            ed.goto(row, col);
                        }
                        cx.notify();
                    }))
                    .on_scroll_wheel(cx.listener(|t, e: &gpui::ScrollWheelEvent, _, cx| {
                        if let Some(ed) = &mut t.files.ed {
                            let d = (e.delta.pixel_delta(px(CELL_H)).y / px(CELL_H)).round() as i32;
                            ed.top = (ed.top as i32 - d).clamp(0, ed.lines.len() as i32 - 1) as usize;
                        }
                        cx.notify();
                    }))
                    .child(gpui::canvas(move |b, _, _| area.set(b), |_, _, _, _| {}).absolute().size_full())
                    .child(div().flex().flex_col().children(lines))));
        }
        Some(panel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn editing_splits_and_joins_lines() {
        let mut e = Editor { path: PathBuf::new(), lines: vec!["héllo".into()], row: 0, col: 2, top: 0, left: 0, follow: false, dirty: false, discard: false, msg: String::new(), area: Default::default() };
        e.insert("a\nb");
        assert_eq!(e.lines, ["héa", "bllo"]);
        e.backspace(); e.backspace();
        assert_eq!((e.lines.clone(), e.row, e.col), (vec!["héallo".to_string()], 0, 3));
        e.goto(9, 99);
        assert_eq!((e.row, e.col), (0, 6));
    }
}
