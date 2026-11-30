//! Design tokens. Every colour in the UI comes from here, through the active theme.
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicUsize, Ordering};

pub const RADIUS: f32 = 8.0;
pub const UI_FONT: &str = "DM Sans"; // chrome: buttons, labels, rails
pub const DISPLAY_FONT: &str = "Bricolage Grotesque"; // headings and the wordmark
#[cfg(target_os = "macos")]
pub const CHAT_FONT: &str = "Menlo"; // transcript, tool cards, composer
#[cfg(not(target_os = "macos"))]
pub const CHAT_FONT: &str = "DejaVu Sans Mono"; // same 0.602 em advance as Menlo, so the terminal grid still lines up
/// Left padding of a top bar: room for the macOS window buttons, which sit over the content.
pub const BAR_PAD: f32 = if cfg!(target_os = "macos") { 84. } else { 16. };
/// Shortcut hints are written with Cmd; other systems use Ctrl for the same keys.
pub fn keys(s: &str) -> String { if cfg!(target_os = "macos") { s.to_string() } else { s.replace("Cmd", "Ctrl") } }

/// One palette. A family (below) pairs a dark and a light one.
pub struct Theme {
    #[allow(dead_code)] // read by the contrast test
    pub dark: bool,
    pub bg: u32,
    pub surface: u32,
    pub raised: u32,
    pub border: u32,
    pub text: u32,
    pub muted: u32,
    pub faint: u32,
    pub accent: u32,
    pub on_accent: u32, // text on accent fills
    pub ok: u32,
    pub warn: u32,
    pub danger: u32,
    pub add_bg: u32, // diff tints
    pub del_bg: u32,
}

macro_rules! t {
    ($dark:expr, $bg:expr, $surface:expr, $raised:expr, $border:expr, $text:expr, $muted:expr, $faint:expr,
     $accent:expr, $on:expr, $ok:expr, $warn:expr, $danger:expr, $add:expr, $del:expr) => {
        Theme { dark: $dark, bg: $bg, surface: $surface, raised: $raised, border: $border, text: $text, muted: $muted,
                faint: $faint, accent: $accent, on_accent: $on, ok: $ok, warn: $warn, danger: $danger, add_bg: $add, del_bg: $del }
    };
}

pub struct Family {
    pub name: &'static str,
    pub dark: Theme,
    pub light: Theme,
}

/// manybots' own theme (the default) and one per agent. Each in dark and light.
pub static FAMILIES: [Family; 4] = [
    Family { name: "manybots",
        dark:  t!(true,  0x131316, 0x1a1a1f, 0x24242b, 0x31313a, 0xf4f1f3, 0xa9a5af, 0x6c6873, 0xff5c8a, 0x2a0614, 0x6fd3a0, 0xf0c36a, 0xff6b5e, 0x143325, 0x3a1d20),
        light: t!(false, 0xfbf9fa, 0xf2eef0, 0xe9e3e6, 0xdad2d6, 0x1a1417, 0x5e555a, 0x9a9097, 0xc81f58, 0xffffff, 0x1f7a52, 0x8d6200, 0xb0301f, 0xdcf3e6, 0xfce1de) },
    Family { name: "Claude",
        dark:  t!(true,  0x262624, 0x1f1e1d, 0x30302e, 0x3d3d3a, 0xf0eee6, 0xb0aea5, 0x7a7870, 0xd97757, 0x1f1e1d, 0x7fc88f, 0xe0b252, 0xf2736b, 0x1f3326, 0x3d2220),
        light: t!(false, 0xfaf9f5, 0xf0eee6, 0xe8e5da, 0xdad7ca, 0x1f1e1d, 0x5e5d59, 0x9a978c, 0xb5532f, 0xffffff, 0x2e7d46, 0x8a6100, 0xb42318, 0xdcf0df, 0xfbe0dc) },
    Family { name: "Codex",
        dark:  t!(true,  0x0f0f10, 0x171718, 0x232325, 0x2e2e31, 0xececec, 0xa1a1a6, 0x6b6b70, 0x19c37d, 0x04140d, 0x6ccf8e, 0xf2c14e, 0xff6b6b, 0x12281c, 0x331a1c),
        light: t!(false, 0xffffff, 0xf7f7f8, 0xececee, 0xdcdce0, 0x0d0d0d, 0x5d5d63, 0x9a9aa0, 0x0a7f5a, 0xffffff, 0x1a7f37, 0x9a6700, 0xc62828, 0xdcf5e3, 0xfde3e3) },
    Family { name: "Antigravity",
        dark:  t!(true,  0x101218, 0x171a22, 0x20242f, 0x2b3040, 0xe8eaf0, 0xa0a8bc, 0x667089, 0x7ba7ff, 0x08142e, 0x81c995, 0xfdd663, 0xf28b82, 0x15291f, 0x34202a),
        light: t!(false, 0xfbfcff, 0xf1f3f9, 0xe5e8f1, 0xd5d9e6, 0x1a1d27, 0x555c70, 0x949bb0, 0x1a62e0, 0xffffff, 0x1e7e34, 0x946200, 0xc5221f, 0xdff3e4, 0xfce4e2) },
];

/// How the light/dark choice is made.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mode { System, Dark, Light }

impl Mode {
    pub fn key(self) -> &'static str { match self { Mode::System => "system", Mode::Dark => "dark", Mode::Light => "light" } }
    pub fn parse(s: &str) -> Option<Mode> { Some(match s { "system" => Mode::System, "dark" => Mode::Dark, "light" => Mode::Light, _ => return None }) }
}

static FAMILY: AtomicUsize = AtomicUsize::new(0);
static MODE: AtomicU8 = AtomicU8::new(0);
static OS_DARK: AtomicBool = AtomicBool::new(true);

pub fn family() -> usize { FAMILY.load(Ordering::Relaxed) }
pub fn set_family(i: usize) { FAMILY.store(i.min(FAMILIES.len() - 1), Ordering::Relaxed); }
pub fn mode() -> Mode { match MODE.load(Ordering::Relaxed) { 1 => Mode::Dark, 2 => Mode::Light, _ => Mode::System } }
pub fn set_mode(m: Mode) { MODE.store(match m { Mode::System => 0, Mode::Dark => 1, Mode::Light => 2 }, Ordering::Relaxed); }
/// Called every frame with what the OS currently says, so "System" follows it live.
pub fn set_os_dark(d: bool) { OS_DARK.store(d, Ordering::Relaxed); }
pub fn is_dark() -> bool { match mode() { Mode::Dark => true, Mode::Light => false, Mode::System => OS_DARK.load(Ordering::Relaxed) } }

pub fn of(f: usize, dark: bool) -> &'static Theme { let f = &FAMILIES[f.min(FAMILIES.len() - 1)]; if dark { &f.dark } else { &f.light } }
pub fn cur() -> &'static Theme { of(family(), is_dark()) }
pub fn family_name() -> &'static str { FAMILIES[family()].name }

pub fn find(name: &str) -> Option<usize> { FAMILIES.iter().position(|f| f.name.eq_ignore_ascii_case(name.trim())) }

fn file() -> std::path::PathBuf { crate::history::dir().join("theme") }

/// File is "<family>\n<mode>". A name that no longer exists (older builds had more themes) keeps the default.
pub fn load() {
    let text = std::fs::read_to_string(file()).unwrap_or_default();
    let mut it = text.lines();
    let first = it.next().unwrap_or("").trim();
    if let Some(i) = find(first) {
        set_family(i);
        set_mode(it.next().and_then(Mode::parse).unwrap_or(Mode::System));
        return;
    }
}
pub fn save() { let _ = std::fs::write(file(), format!("{}\n{}", family_name(), mode().key())); }

pub fn bg() -> u32 { cur().bg }
pub fn surface() -> u32 { cur().surface }
pub fn raised() -> u32 { cur().raised }
pub fn border() -> u32 { cur().border }
pub fn fg() -> u32 { cur().text }
pub fn muted() -> u32 { cur().muted }
pub fn faint() -> u32 { cur().faint }
pub fn accent() -> u32 { cur().accent }
pub fn on_accent() -> u32 { cur().on_accent }
pub fn ok() -> u32 { cur().ok }
pub fn warn() -> u32 { cur().warn }
pub fn danger() -> u32 { cur().danger }
pub fn add_bg() -> u32 { cur().add_bg }
pub fn del_bg() -> u32 { cur().del_bg }

#[cfg(test)]
mod tests {
    use super::*;

    fn lum(c: u32) -> f64 {
        let f = |v: u32| { let v = v as f64 / 255.0; if v <= 0.03928 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) } };
        0.2126 * f(c >> 16 & 255) + 0.7152 * f(c >> 8 & 255) + 0.0722 * f(c & 255)
    }
    fn ratio(a: u32, b: u32) -> f64 { let (x, y) = (lum(a), lum(b)); (x.max(y) + 0.05) / (x.min(y) + 0.05) }

    #[test]
    fn every_variant_is_readable() {
        let mut bad = vec![];
        for fam in FAMILIES.iter() {
            for (label, t) in [("dark", &fam.dark), ("light", &fam.light)] {
                let name = format!("{} {label}", fam.name);
                let checks = [
                    ("text on bg", ratio(t.text, t.bg), 7.0), ("text on surface", ratio(t.text, t.surface), 7.0),
                    ("muted on bg", ratio(t.muted, t.bg), 4.5), ("muted on surface", ratio(t.muted, t.surface), 4.5),
                    ("on_accent on accent", ratio(t.on_accent, t.accent), 4.5), ("accent on bg", ratio(t.accent, t.bg), 3.0),
                    ("danger on surface", ratio(t.danger, t.surface), 3.0), ("ok on add_bg", ratio(t.ok, t.add_bg), 3.0),
                    ("danger on del_bg", ratio(t.danger, t.del_bg), 3.0), ("faint on bg", ratio(t.faint, t.bg), 2.0),
                ];
                for (what, got, min) in checks { if got < min { bad.push(format!("{name}: {what} {got:.2} < {min}")); } }
                assert_eq!(t.dark, label == "dark", "{name} flag");
                assert_eq!(lum(t.bg) < 0.4, t.dark, "{name} bg lightness");
            }
        }
        assert!(bad.is_empty(), "\n{}", bad.join("\n"));
    }

    #[test]
    fn names_are_unique_and_findable() {
        for (i, f) in FAMILIES.iter().enumerate() { assert_eq!(find(f.name), Some(i)); }
    }
}
