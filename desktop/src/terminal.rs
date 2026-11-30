//! An embedded terminal: a real shell on a PTY, parsed by alacritty's terminal emulator. This module owns the
//! shell and turns the screen into rows of coloured text; main.rs draws them and feeds keystrokes back in.
use alacritty_terminal::event::{Event, EventListener, WindowSize};
use alacritty_terminal::event_loop::{EventLoop, EventLoopSender, Msg};
use alacritty_terminal::grid::{Dimensions, Scroll};
use alacritty_terminal::sync::FairMutex;
use alacritty_terminal::term::{cell::Flags, Config, Term};
use alacritty_terminal::tty;
use alacritty_terminal::vte::ansi::{Color, CursorShape, NamedColor};
use std::ops::Range;
use std::path::PathBuf;
use std::sync::Arc;

/// Menlo 12 px: how big one character cell is, for turning a panel size into columns and rows.
pub const CELL_W: f32 = 7.22;
pub const CELL_H: f32 = 16.0;

/// Tells the UI to redraw whenever the shell prints something.
#[derive(Clone)]
struct Proxy(async_channel::Sender<()>);
impl EventListener for Proxy {
    fn send_event(&self, e: Event) {
        if matches!(e, Event::Wakeup | Event::Exit | Event::ChildExit(_) | Event::Title(_)) { let _ = self.0.try_send(()); }
    }
}

struct Size { cols: usize, rows: usize }
impl Dimensions for Size {
    fn total_lines(&self) -> usize { self.rows }
    fn screen_lines(&self) -> usize { self.rows }
    fn columns(&self) -> usize { self.cols }
}

/// One drawn style run inside a row: byte range into the row text, colours (None = theme default), bold.
pub type Run = (Range<usize>, Option<u32>, Option<u32>, bool);
pub struct Row { pub text: String, pub runs: Vec<Run> }

pub struct Terminal {
    term: Arc<FairMutex<Term<Proxy>>>,
    tx: EventLoopSender,
    pub cols: u16,
    pub rows: u16,
}

impl Terminal {
    pub fn new(cwd: PathBuf, cols: u16, rows: u16, wake: async_channel::Sender<()>) -> std::io::Result<Self> {
        Self::with_shell(None, cwd, cols, rows, wake)
    }

    fn with_shell(shell: Option<tty::Shell>, cwd: PathBuf, cols: u16, rows: u16, wake: async_channel::Sender<()>) -> std::io::Result<Self> {
        let size = WindowSize { num_lines: rows, num_cols: cols, cell_width: CELL_W as u16, cell_height: CELL_H as u16 };
        let mut env = std::collections::HashMap::new();
        env.insert("TERM".to_string(), "xterm-256color".to_string());
        env.insert("COLORTERM".to_string(), "truecolor".to_string());
        let opts = tty::Options { shell, working_directory: Some(cwd), env, ..Default::default() };
        let pty = tty::new(&opts, size, 0)?;
        let proxy = Proxy(wake);
        let term = Arc::new(FairMutex::new(Term::new(Config::default(), &Size { cols: cols as usize, rows: rows as usize }, proxy.clone())));
        let el = EventLoop::new(term.clone(), proxy, pty, false, false)?;
        let tx = el.channel();
        el.spawn();
        Ok(Self { term, tx, cols, rows })
    }

    pub fn write(&self, bytes: Vec<u8>) { let _ = self.tx.send(Msg::Input(bytes.into())); }

    pub fn resize(&mut self, cols: u16, rows: u16) {
        let (cols, rows) = (cols.max(8), rows.max(2));
        if (cols, rows) == (self.cols, self.rows) { return; }
        (self.cols, self.rows) = (cols, rows);
        self.term.lock().resize(Size { cols: cols as usize, rows: rows as usize });
        let _ = self.tx.send(Msg::Resize(WindowSize { num_lines: rows, num_cols: cols, cell_width: CELL_W as u16, cell_height: CELL_H as u16 }));
    }

    /// Scrollback: positive lines move toward older output.
    pub fn scroll(&self, lines: i32) { self.term.lock().scroll_display(Scroll::Delta(lines)); }

    pub fn selection_text(&self) -> Option<String> { self.term.lock().selection_to_string() }

    /// The visible screen as rows of text with colour runs.
    pub fn rows(&self, dark: bool) -> Vec<Row> {
        let term = self.term.lock();
        let content = term.renderable_content();
        let (cols, rows) = (self.cols as usize, self.rows as usize);
        let mut grid: Vec<Vec<(char, Option<u32>, Option<u32>, bool)>> = vec![vec![(' ', None, None, false); cols]; rows];
        for cell in content.display_iter {
            let r = cell.point.line.0 + content.display_offset as i32;
            let c = cell.point.column.0;
            if r < 0 || r as usize >= rows || c >= cols || cell.flags.intersects(Flags::WIDE_CHAR_SPACER | Flags::LEADING_WIDE_CHAR_SPACER) { continue; }
            let (mut fg, mut bg) = (color(cell.fg, dark), color(cell.bg, dark));
            if cell.flags.contains(Flags::INVERSE) { std::mem::swap(&mut fg, &mut bg); if fg.is_none() { fg = Some(if dark { 0x1a1a1a } else { 0xf5f5f5 }); } if bg.is_none() { bg = Some(if dark { 0xe6e6e6 } else { 0x222222 }); } }
            let ch = if cell.flags.contains(Flags::HIDDEN) || cell.c == '\0' { ' ' } else { cell.c };
            grid[r as usize][c] = (ch, fg, bg, cell.flags.contains(Flags::BOLD));
        }
        // the cursor is drawn as an inverted cell
        if content.cursor.shape != CursorShape::Hidden && content.display_offset == 0 {
            let (r, c) = (content.cursor.point.line.0, content.cursor.point.column.0);
            if r >= 0 && (r as usize) < rows && c < cols {
                let cell = &mut grid[r as usize][c];
                (cell.1, cell.2) = (Some(if dark { 0x111111 } else { 0xffffff }), Some(if dark { 0xf0f0f0 } else { 0x1a1a1a }));
            }
        }
        grid.into_iter().map(|row| {
            let mut text = String::new();
            let mut runs: Vec<Run> = vec![];
            for (ch, fg, bg, bold) in row {
                let start = text.len();
                text.push(ch);
                match runs.last_mut() {
                    Some(last) if (last.1, last.2, last.3) == (fg, bg, bold) => last.0.end = text.len(),
                    _ => runs.push((start..text.len(), fg, bg, bold)),
                }
            }
            Row { text, runs }
        }).collect()
    }
}

impl Drop for Terminal { fn drop(&mut self) { let _ = self.tx.send(Msg::Shutdown); } }

/// ANSI colours tuned for each mode so both stay readable on the theme's background.
fn ansi(n: usize, dark: bool) -> u32 {
    const DARK: [u32; 16] = [0x3b3b3b, 0xff6b6b, 0x6fd3a0, 0xf0c36a, 0x6aa9ff, 0xd98cf0, 0x5fd1d1, 0xd0d0d0,
        0x6e6e6e, 0xff8f8f, 0x8fe8b8, 0xf7d98a, 0x8cc0ff, 0xe6aaf7, 0x86e6e6, 0xffffff];
    const LIGHT: [u32; 16] = [0x1a1a1a, 0xb42318, 0x1f7a52, 0x8d6200, 0x1a56c4, 0x8a2fb0, 0x0e7490, 0x5a5a5a,
        0x4a4a4a, 0xd1342a, 0x2a9467, 0xa67700, 0x2f6fe0, 0xa346cc, 0x1291b0, 0x1a1a1a];
    if dark { DARK[n & 15] } else { LIGHT[n & 15] }
}

fn color(c: Color, dark: bool) -> Option<u32> {
    match c {
        Color::Spec(rgb) => Some((rgb.r as u32) << 16 | (rgb.g as u32) << 8 | rgb.b as u32),
        Color::Indexed(i) => Some(match i as usize {
            n if n < 16 => ansi(n, dark),
            n if n < 232 => { let n = n - 16; let lv = |v: usize| if v == 0 { 0 } else { 55 + 40 * v as u32 }; lv(n / 36) << 16 | lv(n / 6 % 6) << 8 | lv(n % 6) }
            n => { let g = 8 + 10 * (n as u32 - 232); g << 16 | g << 8 | g }
        }),
        Color::Named(n) => match n {
            NamedColor::Foreground | NamedColor::Background | NamedColor::Cursor | NamedColor::BrightForeground | NamedColor::DimForeground => None,
            other => { let i = other as usize; Some(ansi(if i >= 259 { i - 259 } else { i }, dark)) }
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shell_prints_into_the_grid() {
        let (tx, _rx) = async_channel::unbounded();
        let shell = tty::Shell::new("/bin/sh".into(), vec!["-c".into(), "printf '\\033[31mhello\\033[0m world'; sleep 1".into()]);
        let t = Terminal::with_shell(Some(shell), std::env::temp_dir(), 40, 5, tx).unwrap();
        let mut found = None;
        for _ in 0..40 {
            std::thread::sleep(std::time::Duration::from_millis(50));
            let rows = t.rows(true);
            if rows[0].text.starts_with("hello world") { found = Some(rows); break; }
        }
        let rows = found.expect("the shell's output never reached the grid");
        assert_eq!(rows[0].runs[0].1, Some(0xff6b6b), "red text should carry the ansi red");
        assert_eq!(rows[0].text.len(), 40);
    }
}
