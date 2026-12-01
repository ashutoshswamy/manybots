mod agent;
mod api;
mod auth;
mod commands;
mod history;
mod input;
mod md;
mod difftext;
#[cfg(target_os = "macos")]
mod browser;
mod files;
mod models;
mod terminal;
mod runner;
mod theme;
mod usage;
mod undo;
mod git;
mod links;
mod extras;
mod voice;
mod updater;
mod providers;

use agent::{Access, Status};
use api::{Api, Ev, FileChange, Joined, Limit, Tool, Usage};
use commands::{Catalog, Cmd};
use gpui::{
    prelude::*, px, rgb, size, point, Animation, AnimationExt, App, Application, Bounds, ClipboardItem, Context, Entity,
    FontWeight, Focusable, HighlightStyle, PathPromptOptions, ScrollHandle, SharedString, StyledText, TitlebarOptions,
    Window, WindowAppearance, WindowBounds, WindowControlArea, WindowOptions, div, pulsating_between,
};
use input::{Changed, Complete, Key, Nav, Submit, TextInput};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}};
use std::time::{Duration, Instant};
use theme::*;

const BUILT_IN_SERVER: &str = match option_env!("MANYBOTS_SERVER") { Some(s) => s, None => "https://manybots.online" };

/// The relay to suggest: set at launch with MANYBOTS_SERVER, else the one baked in at build time.
fn default_server() -> String { std::env::var("MANYBOTS_SERVER").unwrap_or_else(|_| BUILT_IN_SERVER.to_string()) }
const AGENTS: [&str; 3] = ["claude", "codex", "antigravity"];
const R: f32 = RADIUS;
const TERM_ROWS: u16 = 14; // visible lines in the terminal panel
const TERM_BAR: f32 = 30.; // its title bar

/// The icons ship inside the binary: three agent logos (simple-icons for Claude and OpenAI, the Antigravity favicon shape) and Heroicons.
struct Icons;
impl gpui::AssetSource for Icons {
    fn load(&self, path: &str) -> gpui::Result<Option<std::borrow::Cow<'static, [u8]>>> {
        let bytes: &'static [u8] = match path {
            "icons/manybots.svg" => include_bytes!("../assets/icons/manybots.svg"),
            "icons/claude.svg" => include_bytes!("../assets/icons/claude.svg"),
            "icons/codex.svg" => include_bytes!("../assets/icons/codex.svg"),
            "icons/antigravity.svg" => include_bytes!("../assets/icons/antigravity.svg"),
            "icons/hero/arrow-left.svg" => include_bytes!("../assets/icons/hero/arrow-left.svg"),
            "icons/hero/arrow-right.svg" => include_bytes!("../assets/icons/hero/arrow-right.svg"),
            "icons/hero/arrow-right-end-on-rectangle.svg" => include_bytes!("../assets/icons/hero/arrow-right-end-on-rectangle.svg"),
            "icons/hero/arrow-right-start-on-rectangle.svg" => include_bytes!("../assets/icons/hero/arrow-right-start-on-rectangle.svg"),
            "icons/hero/chart-bar.svg" => include_bytes!("../assets/icons/hero/chart-bar.svg"),
            "icons/hero/check.svg" => include_bytes!("../assets/icons/hero/check.svg"),
            "icons/hero/clipboard-document.svg" => include_bytes!("../assets/icons/hero/clipboard-document.svg"),
            "icons/hero/command-line.svg" => include_bytes!("../assets/icons/hero/command-line.svg"),
            "icons/hero/folder-open.svg" => include_bytes!("../assets/icons/hero/folder-open.svg"),
            "icons/hero/link.svg" => include_bytes!("../assets/icons/hero/link.svg"),
            "icons/hero/paper-airplane.svg" => include_bytes!("../assets/icons/hero/paper-airplane.svg"),
            "icons/hero/plus.svg" => include_bytes!("../assets/icons/hero/plus.svg"),
            "icons/hero/squares-2x2.svg" => include_bytes!("../assets/icons/hero/squares-2x2.svg"),
            "icons/hero/swatch.svg" => include_bytes!("../assets/icons/hero/swatch.svg"),
            "icons/hero/x-mark.svg" => include_bytes!("../assets/icons/hero/x-mark.svg"),
            "icons/hero/chat-bubble-left-right.svg" => include_bytes!("../assets/icons/hero/chat-bubble-left-right.svg"),
            "icons/hero/shield-check.svg" => include_bytes!("../assets/icons/hero/shield-check.svg"),
            "icons/hero/cpu-chip.svg" => include_bytes!("../assets/icons/hero/cpu-chip.svg"),
            "icons/hero/trash.svg" => include_bytes!("../assets/icons/hero/trash.svg"),
            "icons/hero/paper-clip.svg" => include_bytes!("../assets/icons/hero/paper-clip.svg"),
            "icons/hero/stop.svg" => include_bytes!("../assets/icons/hero/stop.svg"),
            "icons/hero/adjustments-horizontal.svg" => include_bytes!("../assets/icons/hero/adjustments-horizontal.svg"),
            "icons/hero/code-bracket-square.svg" => include_bytes!("../assets/icons/hero/code-bracket-square.svg"),
            "icons/hero/globe-alt.svg" => include_bytes!("../assets/icons/hero/globe-alt.svg"),
            "icons/hero/arrow-path.svg" => include_bytes!("../assets/icons/hero/arrow-path.svg"),
            _ => return Ok(None),
        };
        Ok(Some(std::borrow::Cow::Borrowed(bytes)))
    }
    fn list(&self, _path: &str) -> gpui::Result<Vec<gpui::SharedString>> { Ok(vec![]) }
}

/// A picture of what a session looks like, drawn with the app's own tokens. Example content, not live data.
fn session_preview() -> gpui::Div {
    let face = |initial: &str, color: u32| div().size(px(24.)).flex_none().rounded_full().bg(rgb(color))
        .text_color(rgb(bg())).text_size(px(11.)).font_weight(FontWeight::BOLD).flex().items_center().justify_center().child(initial.to_string());
    let row = |who: &str, color: u32, text: &str| div().flex().gap_3().child(div().w(px(56.)).flex_none().whitespace_nowrap().text_color(rgb(color)).child(who.to_string()))
        .child(div().flex_1().min_w_0().text_color(rgb(fg())).child(text.to_string()));
    let diff = |sign: &str, color: u32, tint: u32, text: &str| div().flex().gap_2().px_2().bg(rgb(tint)).text_color(rgb(color))
        .child(sign.to_string()).child(div().min_w_0().truncate().child(text.to_string()));
    div().w_full().rounded(px(R + 4.)).bg(rgb(surface())).border_1().border_color(rgb(border())).overflow_hidden().flex().flex_col()
        .child(div().flex().items_center().gap_2().px_4().py_3().border_b_1().border_color(rgb(border()))
            .child(logo("claude", 16.)).child(div().font_weight(FontWeight::SEMIBOLD).child("Claude"))
            .child(div().text_size(px(12.)).text_color(rgb(faint())).child("host runs it"))
            .child(div().flex_1())
            .child(div().flex().flex_none().items_center().gap_1().child(face("M", accent())).child(face("D", ok())).child(face("A", warn())))
            .child(div().flex_none().text_size(px(12.)).text_color(rgb(muted())).ml_1().child("3 in session")))
        .child(div().font_family(CHAT_FONT).text_size(px(12.)).px_4().py_4().flex().flex_col().gap_3()
            .child(row("Maya", muted(), "Add rate limiting to the login route"))
            .child(row("Claude", accent(), "Reading the route first, then adding a limiter."))
            .child(div().pl(px(68.)).flex().flex_col().gap_2()
                .child(div().flex().items_center().gap_2()
                    .child(div().text_color(rgb(ok())).child("✓"))
                    .child(div().px_2().rounded(px(4.)).bg(rgb(raised())).text_color(rgb(muted())).child("Edit"))
                    .child(div().text_color(rgb(fg())).child("src/auth/login.ts")))
                .child(div().rounded(px(R)).border_1().border_color(rgb(border())).overflow_hidden().flex().flex_col()
                    .child(diff("-", danger(), del_bg(), "const user = await find(email)"))
                    .child(diff("+", ok(), add_bg(), "if (limiter.hit(ip)) return tooMany()"))))
            .child(div().flex().gap_3().pl_2().border_l_2().border_color(rgb(accent()))
                .child(div().w(px(48.)).flex_none().whitespace_nowrap().text_color(rgb(muted())).child("Dev"))
                .child(div().flex_1().min_w_0().child("@Maya is five a minute the right limit?"))))
        .child(div().flex().items_center().gap_2().px_4().py_3().border_t_1().border_color(rgb(border()))
            .child(div().flex_1().h(px(32.)).px_3().flex().items_center().rounded(px(R)).border_1().border_color(rgb(border())).font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(faint())).child("Prompt claude"))
            .child(div().size(px(32.)).flex().items_center().justify_center().rounded(px(R)).bg(rgb(accent())).child(icon("paper-airplane", on_accent()))))
}

/// Profile image, agent logo, or coloured initial.
fn face(who: &str, agent: &str, image: Option<&Arc<gpui::Image>>) -> gpui::AnyElement {
    let circle = div().size(px(28.)).flex_none().rounded_full().flex().items_center().justify_center();
    if who == agent && image.is_none() {
        return circle.bg(rgb(surface())).border_1().border_color(rgb(border())).child(logo(agent, 16.)).into_any_element();
    }
    if let Some(img) = image { return gpui::img(img.clone()).size(px(28.)).flex_none().rounded_full().object_fit(gpui::ObjectFit::Cover).into_any_element(); }
    let color = if who == "!" { danger() } else { [accent(), ok(), warn()][who.bytes().fold(0usize, |h, b| h.wrapping_mul(31).wrapping_add(b as usize)) % 3] };
    let initial = if who == "!" { "!".to_string() } else { who.chars().next().map(|c| c.to_uppercase().to_string()).unwrap_or_default() };
    circle.bg(rgb(color)).text_color(rgb(bg())).text_size(px(12.)).font_weight(FontWeight::BOLD).child(initial).into_any_element()
}

/// manybots' own mark, in the theme's accent, with the name beside it.
fn wordmark(size: f32) -> gpui::Div {
    div().flex().items_center().gap_2()
        .child(gpui::svg().path("icons/manybots.svg").size(px(size * 1.1)).flex_none().text_color(rgb(accent())))
        .child(div().font_family(DISPLAY_FONT).text_size(px(size)).font_weight(FontWeight::BOLD).child("manybots"))
}

/// An agent's logo in its brand colour (OpenAI's mark follows the text colour, so it works in both modes).
fn logo(agent: &str, size: f32) -> gpui::Svg {
    let (file, color) = match agent { "claude" => ("claude", 0xd97757), "antigravity" => ("antigravity", 0x3186ff), _ => ("codex", fg()) };
    gpui::svg().path(format!("icons/{file}.svg")).size(px(size)).flex_none().text_color(rgb(color))
}

enum Msg {
    Models(String, Vec<models::Opt>),
    Status(String, Status),
    Catalog(String, Catalog),
    Joined(Result<Joined, String>, String, String), // result, server, my name
    Carried(Result<Joined, String>, String, String, String, String), // joined a new session the host carried us into: result, server, my name, session to go back to, host
    Ev(String, Ev),                                 // session id, event
    Link(Result<String, String>),
    Share(String, Result<String, String>),
    Room(String, api::Room),
    Avatar(String, String, Arc<gpui::Image>),
    Err(String),
    Url(String),
    Account(Result<auth::Account, String>),
    Git(Result<git::Status, String>, String), // status or error, and a note about what just happened
    Voice(String),
    VoiceEnd(Result<(), String>),
    Providers(providers::Report), // usage read from the agents' own logs
    Update(updater::Staged), // a newer build is downloaded and ready
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    Attach(std::path::PathBuf), // a page or screenshot from the browser, for the next message
}

enum Line {
    Msg { who: String, text: String, mid: Option<String> },  // a prompt, or the agent's reply
    Chat { who: String, text: String, mid: Option<String> }, // person to person
    Note(String),
    Tool(Tool),
    Files(String, Vec<FileChange>),
}

#[derive(Default)]
struct Person { runs: u32, tokens: u64, cost: f64 }

/// Everything the agents reported using in this session. Rebuilt from the event log on reopen.
#[derive(Default)]
struct Stats {
    runs: u32, input: u64, cached: u64, output: u64, ms: u64,
    cost: f64, has_cost: bool,
    model: Option<String>,
    limits: Vec<Limit>,
    ctx: Option<u64>, ctx_max: Option<u64>, // how full the conversation is, per the latest run
    last_who: String, // usage follows the prompt that caused it
    by_person: Vec<(String, Person)>,
}

impl Stats {
    fn add(&mut self, u: &Usage) {
        self.runs += 1;
        self.input += u.input; self.cached += u.cached; self.output += u.output; self.ms += u.ms.unwrap_or(0);
        if let Some(c) = u.cost { self.cost += c; self.has_cost = true; }
        if u.model.is_some() { self.model = u.model.clone(); }
        if u.ctx.is_some() { self.ctx = u.ctx; self.ctx_max = u.ctx_max.or(self.ctx_max); }
        if !u.limits.is_empty() { self.limits = u.limits.clone(); }
        let who = if self.last_who.is_empty() { "Unknown".to_string() } else { self.last_who.clone() };
        let i = match self.by_person.iter().position(|(n, _)| *n == who) { Some(i) => i, None => { self.by_person.push((who, Person::default())); self.by_person.len() - 1 } };
        let p = &mut self.by_person[i].1;
        p.runs += 1; p.tokens += u.input + u.output; p.cost += u.cost.unwrap_or(0.0);
    }
}

/// Spend so far, when the agent reports it.
fn cost_of(st: &Stats) -> Option<f64> { st.has_cost.then_some(st.cost) }

/// The fullest plan window, as a percentage.
fn pct_of(st: &Stats) -> Option<f64> { st.limits.iter().map(|l| l.pct).reduce(f64::max) }

/// A desktop notification. Best effort: no notification service is not an error.
fn notify(title: &str, body: &str) {
    let clean = |s: &str| s.replace(['\\', '"'], " ").replace('\n', " ");
    let (title, body) = (clean(title), clean(body));
    let _ = if cfg!(target_os = "macos") {
        std::process::Command::new("osascript").args(["-e", &format!("display notification \"{body}\" with title \"{title}\"")]).spawn()
    } else {
        std::process::Command::new("notify-send").args([&title, &body]).spawn()
    };
}

fn fmt_tokens(n: u64) -> String {
    match n { 0..=999 => n.to_string(), 1_000..=999_999 => format!("{:.1}k", n as f64 / 1e3), _ => format!("{:.2}M", n as f64 / 1e6) }
}

fn fmt_span(secs: u64) -> String {
    match secs { 0..=59 => format!("{secs}s"), 60..=3599 => format!("{}m", secs / 60), 3600..=86399 => format!("{}h {}m", secs / 3600, secs % 3600 / 60), _ => format!("{}d {}h", secs / 86400, secs % 86400 / 3600) }
}

#[derive(Default)]
struct LocalPresence {
    typed: Option<Instant>,
    cursor: Option<(api::Cursor, Instant)>,
}

struct Sess {
    stats: Stats,
    catalog: Option<api::CatalogEv>, // what the owner's machine can do (host mode)
    j: Joined,
    api: Api,
    me: String,
    lines: Vec<Line>,
    invite: String,
    inv_role: &'static str,
    members: Vec<String>,
    images: HashMap<String, String>,
    avatars: HashMap<String, Arc<gpui::Image>>,
    proposals: Vec<Ev>,
    room: api::Room,
    local: Arc<Mutex<LocalPresence>>,
    willing: Arc<AtomicBool>,
    archived: bool,
    confirming_share: bool,
    share_copied: bool,
    busy: bool,
    copied: bool,
    open: HashSet<String>, // expanded tool cards
    queue: Vec<String>,    // prompts waiting for the agent to finish
    verdict: HashMap<String, bool>, // files in the cards: true kept, false rejected
    warned: bool,          // the spend limit was already announced
    run_started: Option<Instant>,
    tasks: Vec<tokio::task::JoinHandle<()>>,
}

struct Root {
    rt: tokio::runtime::Handle,
    tx: async_channel::Sender<Msg>,
    server: Entity<TextInput>,
    link: Entity<TextInput>,
    name: Entity<TextInput>,
    prompt: Entity<TextInput>,
    agent: &'static str,
    mode: &'static str,
    status: HashMap<String, Status>,
    local_cat: HashMap<String, Catalog>,
    access: runner::AccessCell,
    #[cfg(target_os = "macos")]
    browser: Option<gpui::WindowHandle<browser::BrowserView>>, // the browser window, if open
    terms: Vec<terminal::Terminal>, // embedded shells, the first started when the panel is first opened
    term_cur: usize,
    files: files::Files, // file tree and editor for the working folder
    term_open: bool,
    term_focus: gpui::FocusHandle,
    edit_focus: gpui::FocusHandle,
    controls_menu: Option<String>, // the agent whose run controls are open
    notes: Entity<TextInput>,      // standing instructions for that agent
    sugg_sel: usize,             // highlighted suggestion in the slash / @ picker
    prompt_hist: Vec<String>,    // prompts sent from this screen, for Up / Down recall
    hist_pos: Option<usize>,     // which of them is showing, while browsing
    recalling: bool,             // set while we put a recalled prompt into the box ourselves
    attachments: Vec<std::path::PathBuf>, // files to send with the next prompt
    home_tab: &'static str, // start, join or usage
    confirm_clear: bool, // "Clear local data" awaits confirmation
    pending_all: bool, // "Everything" was clicked and awaits confirmation
    tools_open: bool,
    tools_tab: &'static str,
    search: Entity<TextInput>,
    code: Entity<TextInput>,
    account: Option<auth::Account>,
    avatar: Option<std::sync::Arc<gpui::Image>>,
    model_opts: HashMap<String, Vec<models::Opt>>,
    model_menu: Option<String>, // the agent whose model list is open
    welcome: bool, // the first screen before sign-in
    signin_wait: Option<tokio::task::JoinHandle<()>>, // the loopback listener for the sign-in in progress
    err: String,
    s: Option<Sess>,
    log: ScrollHandle,
    folder: runner::Folder,
    history: Vec<history::Entry>,
    theme_menu: bool,
    share_menu: bool,
    link_mins: u32, // how long a new invite or read-only link works, 5 to 1440
    providers: Option<providers::Report>,
    carry_in: Option<(String, String)>, // (invite link, host) from a carry event, joined once the event is handled
    carry_api: Option<Api>, // the old session whose guests to carry into the session being created
    carry_prompt: Option<(String, Vec<String>)>, // asking: from which session, and who would come
    scanning: bool,
    update: Option<updater::Staged>, // a newer build, ready to swap in on restart
    theme_saved: (usize, theme::Mode), // what to fall back to when the menu closes without a pick
    usage_open: bool,
    parked: Vec<Sess>,         // open sessions that are not showing
    tab_ids: Vec<String>,      // every open session, in tab order
    split: Option<String>,     // a parked session shown beside the active one
    focused: bool,             // the window is in front
    budget: extras::Budget,
    budget_in: Entity<TextInput>,
    saved: Vec<extras::Saved>,
    index: HashMap<String, String>, // session id -> chat text, for searching old sessions
    hsearch: Entity<TextInput>,
    find_open: bool,
    find: Entity<TextInput>,
    find_at: usize,
    palette_open: bool,
    palette: Entity<TextInput>,
    pal_sel: usize,
    git_open: bool,
    git_msg: Entity<TextInput>,
    git_st: Option<git::Status>,
    git_note: String,
    git_busy: bool,
    voice: Option<tokio::task::JoinHandle<()>>,
    voice_base: String,
}

/// "Bob Smith" is tagged as @BobSmith.
/// The relay labels the session owner "Name (owner)". Mentions, member lists and avatars use the plain name.
fn base(who: &str) -> &str { who.strip_suffix(" (owner)").unwrap_or(who) }

fn tag(name: &str) -> String { name.split_whitespace().collect() }

fn usage_label(st: &Stats) -> String {
    match st.limits.first() {
        Some(l) => format!("Usage {:.0}%", l.pct),
        None if st.runs > 0 => format!("Usage {}", fmt_tokens(st.input + st.output)),
        None => "Usage".into(),
    }
}

fn capital(s: &str) -> String {
    let mut c = s.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

/// Byte ranges of @tags that name a known person or the agent.
fn mentions(text: &str, known: &[String]) -> Vec<(std::ops::Range<usize>, String)> {
    let mut out = vec![];
    let mut i = 0;
    while let Some(off) = text[i..].find('@') {
        let start = i + off;
        let end = text[start + 1..].find(|c: char| !(c.is_alphanumeric() || c == '_' || c == '-' || c == '.'))
            .map(|e| start + 1 + e).unwrap_or(text.len());
        let t = text[start + 1..end].trim_end_matches('.');
        if let Some(k) = known.iter().find(|k| k.eq_ignore_ascii_case(t)) {
            out.push((start..start + 1 + t.len(), k.clone()));
        }
        i = end.max(start + 1);
    }
    out
}

impl Root {
    fn new(rt: tokio::runtime::Handle, tx: async_channel::Sender<Msg>, rx: async_channel::Receiver<Msg>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        cx.observe_window_appearance(window, |_, _, cx| cx.notify()).detach(); // "System" mode follows the OS live
        let mk = |cx: &mut Context<Self>, ph: &str| cx.new(|cx| TextInput::new(cx, ph));
        let (server, link, name, prompt) = (mk(cx, "Server URL"), mk(cx, "manybots://join/..."), mk(cx, "Your name"), mk(cx, "Prompt"));
        let search = mk(cx, "Search");
        let (budget_in, hsearch, find, palette, git_msg) = (mk(cx, "e.g. 5"), mk(cx, "Search sessions"), mk(cx, "Find in this chat"), mk(cx, "Type a command"), mk(cx, "Commit message"));
        let budget = extras::Budget::load();
        if budget.limit > 0.0 { budget_in.update(cx, |t, cx| t.set_text(&budget.limit.to_string(), cx)); }
        cx.subscribe(&budget_in, |this, input, _: &Changed, cx| {
            this.budget.limit = input.read(cx).text().trim().parse::<f64>().unwrap_or(0.0).max(0.0);
            this.budget.save();
            if let Some(s) = &mut this.s { s.warned = false; }
            cx.notify();
        }).detach();
        cx.subscribe(&hsearch, |_, _, _: &Changed, cx| cx.notify()).detach();
        cx.subscribe(&find, |this, _, _: &Changed, cx| { this.find_at = 0; this.scroll_to_hit(cx); cx.notify(); }).detach();
        cx.subscribe(&find, |this, _, _: &Submit, cx| this.step_hit(true, cx)).detach();
        cx.subscribe_in(&find, window, |this, _, k: &Key, window, cx| if k.0 == Nav::Esc { this.on_key(k.0, window, cx) }).detach();
        cx.subscribe_in(&git_msg, window, |this, _, k: &Key, window, cx| if k.0 == Nav::Esc { this.toggle_git(window, cx) }).detach();
        cx.subscribe(&git_msg, |this, _, _: &Submit, cx| this.git_commit(false, cx)).detach();
        cx.subscribe(&palette, |this, _, _: &Changed, cx| { this.pal_sel = 0; cx.notify(); }).detach();
        cx.subscribe_in(&palette, window, |this, _, _: &Submit, window, cx| this.run_palette(window, cx)).detach();
        cx.subscribe_in(&palette, window, |this, _, k: &Key, window, cx| this.palette_key(k.0, window, cx)).detach();
        cx.observe_window_activation(window, |this, window, cx| { this.focused = window.is_window_active(); cx.notify(); }).detach();
        let clicks = links::channel();
        cx.spawn_in(window, async move |this, cx| {
            while let Ok(t) = clicks.recv().await {
                if this.update_in(cx, |this, window, cx| this.open_link(t, window, cx)).is_err() { break; }
            }
        }).detach();
        let notes = mk(cx, "e.g. Prefer small commits. Answer briefly.");
        cx.subscribe(&notes, |this, _, _: &Changed, cx| {
            if let Some(a) = this.controls_menu.clone() { models::set_notes(&a, &this.notes.read(cx).text()); }
        }).detach();
        let code = mk(cx, "Paste the sign-in code");
        cx.subscribe(&code, |this, _, _: &Submit, cx| this.redeem_pasted(cx)).detach();
        let account = auth::load();
        if let Some(a) = &account { server.update(cx, |t, cx| t.set_text(&a.server, cx)); name.update(cx, |t, cx| t.set_text(&a.name, cx)); }
        cx.subscribe(&search, |_, _, _: &Changed, cx| cx.notify()).detach();
        server.update(cx, |t, cx| t.set_text(&default_server(), cx));
        cx.subscribe(&prompt, |this, _, _: &Submit, cx| {
            // Enter picks the highlighted suggestion while the picker is open, and sends otherwise.
            let n = this.suggestions(cx).1.len();
            if n > 0 { this.apply(this.sugg_sel.min(n - 1), cx) } else { this.send(cx) }
        }).detach();
        cx.subscribe(&prompt, |this, input, _: &Changed, cx| {
            if let Some(s) = &this.s {
                s.local.lock().unwrap().typed = (!input.read(cx).text().is_empty()).then(Instant::now);
            }
            if this.recalling { this.recalling = false; } else { this.hist_pos = None; this.sugg_sel = 0; }
            cx.notify();
        }).detach();
        cx.subscribe(&prompt, |this, _, _: &Complete, cx| { let n = this.suggestions(cx).1.len(); this.apply(this.sugg_sel.min(n.saturating_sub(1)), cx) }).detach();
        cx.subscribe_in(&prompt, window, |this, _, k: &Key, window, cx| this.on_key(k.0, window, cx)).detach();
        cx.subscribe(&prompt, |this, _, p: &input::PastedImage, cx| { if this.attachments.len() < 10 { this.attachments.push(p.0.clone()); } cx.notify(); }).detach();
        cx.subscribe(&name, |this, _, _: &Submit, cx| this.join(cx)).detach();
        cx.subscribe(&link, |this, _, _: &Submit, cx| this.join(cx)).detach();

        cx.spawn(async move |this, cx| {
            while let Ok(m) = rx.recv().await {
                if this.update(cx, |t, cx| t.handle(m, cx)).is_err() { break; }
            }
        }).detach();

        for a in AGENTS {
            let tx = tx.clone();
            rt.spawn(async move { let _ = tx.send(Msg::Status(a.into(), agent::check(a).await)).await; });
        }
        for a in AGENTS {
            let tx = tx.clone();
            rt.spawn(async move { let _ = tx.send(Msg::Models(a.into(), models::options(a).await)).await; });
        }
        Self::discover(&rt, &tx, None);
        {
            let (tx, server) = (tx.clone(), account.as_ref().map_or_else(default_server, |a| a.server.clone()));
            rt.spawn(async move {
                loop {
                    match updater::check(&server).await {
                        Ok(Some(u)) => { let _ = tx.send(Msg::Update(u)).await; break; }
                        _ => tokio::time::sleep(updater::RECHECK).await,
                    }
                }
            });
        }
        Self {
            rt, tx, server, link, name, prompt, avatar: auth::avatar(), welcome: true, model_opts: HashMap::new(), model_menu: None, agent: "claude", mode: "host", status: HashMap::new(), local_cat: HashMap::new(), access: Default::default(), pending_all: false, confirm_clear: false, home_tab: "start", attachments: vec![], #[cfg(target_os = "macos")] browser: None, terms: vec![], term_cur: 0, files: Default::default(), term_open: false, term_focus: cx.focus_handle(), edit_focus: cx.focus_handle(), controls_menu: None, notes, sugg_sel: 0, prompt_hist: vec![], hist_pos: None, recalling: false, tools_open: false, tools_tab: "commands", search, code, account, signin_wait: None,
            err: String::new(), s: None, log: ScrollHandle::new(), folder: Default::default(), history: history::load(),
            theme_menu: false, share_menu: false, link_mins: 60, providers: None, carry_in: None, carry_api: None, carry_prompt: None, scanning: false, update: None, theme_saved: (theme::family(), theme::mode()), usage_open: false,
            parked: vec![], tab_ids: vec![], split: None, focused: true, budget, budget_in, saved: extras::prompts(), index: extras::load_index(), hsearch,
            find_open: false, find, find_at: 0, palette_open: false, palette, pal_sel: 0, git_open: false, git_msg, git_st: None, git_note: String::new(), git_busy: false,
            voice: None, voice_base: String::new(),
        }
    }

    /// Ask each agent what it can do here. Re-run when the folder changes: projects can add plugins and MCP servers.
    fn discover(rt: &tokio::runtime::Handle, tx: &async_channel::Sender<Msg>, folder: Option<std::path::PathBuf>) {
        for a in AGENTS {
            let (tx, folder) = (tx.clone(), folder.clone());
            rt.spawn(async move {
                let cwd = folder.or_else(|| agent::workdir("discovery").ok()).unwrap_or_else(std::env::temp_dir);
                let _ = tx.send(Msg::Catalog(a.into(), commands::discover(a, cwd).await)).await;
            });
        }
    }

    /// Host mode: tell the room what the agent can do on the owner's machine, and how far it may go.
    fn republish(&self) {
        let Some(s) = &self.s else { return };
        if s.archived || s.j.mode != "host" || s.room.runner != s.j.mid { return; }
        let cat = self.local_cat.get(&s.j.agent).cloned().unwrap_or_default();
        let (api, access) = (s.api.clone(), self.access.lock().unwrap().key());
        self.rt.spawn(async move { let _ = api.publish_catalog(&cat, access).await; });
    }

    /// The catalog that applies to this session: the host's in host mode, your own otherwise.
    fn catalog(&self) -> (Catalog, String) {
        let Some(s) = &self.s else { return (Catalog::default(), "files".into()) };
        let mine = || (self.local_cat.get(&s.j.agent).cloned().unwrap_or_default(), self.access.lock().unwrap().key().to_string());
        if s.j.mode == "local" || s.room.runner == s.j.mid { return mine(); }
        match &s.catalog { Some(c) => (c.catalog.clone(), c.access.clone()), None if s.j.role == "owner" => mine(), None => (Catalog::default(), "files".into()) }
    }

    fn handle(&mut self, m: Msg, cx: &mut Context<Self>) {
        match m {
            Msg::Status(a, s) => { self.status.insert(a, s); }
            Msg::Models(a, v) => { self.model_opts.insert(a, v); }
            Msg::Catalog(a, c) => {
                let mine = self.s.as_ref().is_some_and(|s| s.j.agent == a);
                self.local_cat.insert(a, c);
                if mine { self.republish(); }
            }
            Msg::Joined(Err(e), ..) if e.contains("sign in required") => {
                auth::clear();
                self.account = None;
                self.err = "Your sign-in expired. Sign in again.".into();
            }
            Msg::Joined(Err(e), ..) | Msg::Link(Err(e)) | Msg::Err(e) => self.err = e,
            Msg::Url(u) if u.starts_with("manybots://auth") => if let Some(c) = auth::code_of(&u) { { let server = self.server.read(cx).text(); self.redeem(server, c); } },
            Msg::Url(u) => { self.home_tab = "join"; self.link.update(cx, |t, cx| t.set_text(&u, cx)) }
            Msg::Account(Ok(a)) => {
                auth::save(&a);
                self.avatar = auth::avatar();
                self.name.update(cx, |t, cx| t.set_text(&a.name, cx));
                self.code.update(cx, |t, cx| t.reset_with(cx));
                self.err.clear();
                self.account = Some(a);
                self.rt.spawn(voice::ask_permissions()); // once, right after sign-in
            }
            Msg::Account(Err(e)) => self.err = e,
            Msg::Providers(r) => { self.providers = Some(r); self.scanning = false; }
            Msg::Update(u) => self.update = Some(u),
            Msg::Attach(p) => if self.attachments.len() < 10 { self.attachments.push(p); },
            Msg::Joined(Ok(j), server, name) => {
                let (owner, new) = (j.role == "owner", j.id.clone());
                self.open_session(j, server, name, cx);
                // The host said yes to carrying the teammates over: offer each of them a place in this new session.
                if let Some(old) = self.carry_api.take().filter(|o| owner && o.sid != new) {
                    self.rt.spawn(async move { let _ = old.carry(&new).await; });
                }
            }
            Msg::Carried(Ok(j), server, name, back, host) => {
                self.open_session(j, server, name, cx);
                // Added in the background: put the person back where they were.
                if back.is_empty() { self.go_home(cx); } else { self.switch_to(&back, cx); }
                notify("manybots", &format!("{host} added you to a new session"));
            }
            Msg::Carried(Err(_), ..) => {} // an expired or taken invite: nothing to show
            Msg::Link(Ok(l)) => {
                cx.write_to_clipboard(ClipboardItem::new_string(l.clone()));
                if let Some(s) = &mut self.s { s.invite = l; s.copied = true; }
            }
            Msg::Share(sid, result) => { self.with_sess(&sid, |this| if let Some(s) = &mut this.s {
                match result {
                    Ok(link) => {
                        cx.write_to_clipboard(ClipboardItem::new_string(link));
                        this.err.clear();
                        s.share_copied = true;
                    }
                    Err(e) => this.err = e,
                }
            }); }
            Msg::Avatar(sid, mid, image) => { self.with_sess(&sid, |this| if let Some(s) = &mut this.s { s.avatars.insert(mid, image); }); }
            Msg::Room(sid, room) => {
                let changed = self.with_sess(&sid, |this| {
                    let Some(s) = &mut this.s else { return false };
                    if s.archived { return false; }
                    let changed = s.room != room || s.busy != room.busy;
                    s.busy = room.busy;
                    let took_over = s.room.runner != room.runner && room.runner == s.j.mid;
                    s.room = room;
                    if took_over { this.republish(); }
                    changed
                });
                if changed != Some(true) { return; }
            }
            Msg::Git(r, note) => {
                self.git_busy = false;
                match r { Ok(st) => { self.git_st = Some(st); self.git_note = note; } Err(e) => self.git_note = e }
            }
            Msg::Voice(t) => {
                let text = if self.voice_base.is_empty() { t } else { format!("{} {t}", self.voice_base) };
                self.prompt.update(cx, |p, cx| p.set_text(&text, cx));
            }
            Msg::VoiceEnd(r) => {
                self.voice = None;
                if let Err(e) = r { self.err = e; }
            }
            Msg::Ev(sid, e) => self.on_event(&sid, e),
        }
        cx.notify();
    }

    fn open_session(&mut self, j: Joined, server: String, name: String, cx: &mut Context<Self>) {
        self.err.clear();
        if self.s.as_ref().is_some_and(|s| s.j.id == j.id) { return; }
        if self.parked.iter().any(|p| p.j.id == j.id) { return self.switch_to(&j.id, cx); }
        if self.tab_ids.len() >= 8 { self.err = "Eight sessions are open. Close a tab first.".into(); return; }
        self.park();
        self.attachments.clear();
        self.tab_ids.push(j.id.clone());
        let api = Api::new(&server, &j);
        let (etx, erx) = async_channel::unbounded::<Ev>();
        let willing = Arc::new(AtomicBool::new(false));
        let local = Arc::new(Mutex::new(LocalPresence::default()));
        let h1 = self.rt.spawn(runner::session_loop(api.clone(), j.clone(), etx, self.folder.clone(), self.access.clone(), willing.clone()));
        let (pa, pt, pl, pw) = (api.clone(), self.tx.clone(), local.clone(), willing.clone());
        let h3 = self.rt.spawn(async move {
            let mut poll = tokio::time::interval(Duration::from_millis(900));
            loop {
                poll.tick().await;
                let (typing, cursor) = {
                    let state = pl.lock().unwrap();
                    (state.typed.is_some_and(|t| t.elapsed() < Duration::from_secs(3)),
                        state.cursor.as_ref().filter(|(_, t)| t.elapsed() < Duration::from_secs(4)).map(|(c, _)| c.clone()))
                };
                match pa.presence(typing, pw.load(Ordering::Relaxed), cursor).await {
                    Ok(room) => if pt.send(Msg::Room(pa.sid.clone(), room)).await.is_err() { break; },
                    Err(e) if e == "session ended" => break,
                    Err(_) => {}
                }
            }
        });
        let (tx, sid) = (self.tx.clone(), j.id.clone());
        let h2 = self.rt.spawn(async move { while let Ok(e) = erx.recv().await { if tx.send(Msg::Ev(sid.clone(), e)).await.is_err() { break; } } });
        let title = self.history.iter().find(|e| e.joined.id == j.id).map(|e| e.title.clone()).unwrap_or_default();
        history::upsert(&mut self.history, history::Entry { server, joined: (&j).into(), name: name.clone(), title, ts: history::now() });
        self.prompt.update(cx, |t, cx| t.reset_with(cx));
        let mut room = api::Room::default();
        if j.role == "owner" { room.runner = j.mid.clone(); }
        self.s = Some(Sess {
            room, local, willing, images: HashMap::new(), avatars: HashMap::new(), proposals: vec![],
            archived: false, confirming_share: false, share_copied: false,
            j, api, me: name, lines: vec![], invite: String::new(), inv_role: "editor", members: vec![], busy: false,
            copied: false, open: HashSet::new(), queue: vec![], verdict: HashMap::new(), warned: false, run_started: None, tasks: vec![h1, h2, h3], stats: Stats::default(), catalog: None,
        });
        self.republish();
    }

    /// End the session that is showing. Its shells go with it when it was the last one open.
    fn close_session(&mut self) {
        self.attachments.clear();
        self.persist_index();
        if let Some(s) = self.s.take() {
            self.tab_ids.retain(|i| *i != s.j.id);
            if self.split.as_deref() == Some(&s.j.id) { self.split = None; }
            for t in s.tasks { t.abort(); }
        }
        if self.tab_ids.is_empty() {
            self.terms.clear();
            self.term_cur = 0;
            self.term_open = false;
        }
    }

    fn close_all(&mut self) {
        self.close_session();
        for p in std::mem::take(&mut self.parked) { for t in p.tasks { t.abort(); } }
        self.tab_ids.clear();
        self.split = None;
        self.terms.clear();
        self.term_cur = 0;
        self.term_open = false;
    }

    /// Put the showing session in the background. Its work carries on and it stays a tab.
    fn park(&mut self) { if let Some(s) = self.s.take() { self.parked.push(s); } }

    fn go_home(&mut self, cx: &mut Context<Self>) { self.persist_index(); self.park(); self.attachments.clear(); self.find_open = false; cx.notify(); }

    fn switch_to(&mut self, sid: &str, cx: &mut Context<Self>) {
        if self.s.as_ref().is_some_and(|s| s.j.id == sid) { return; }
        let Some(i) = self.parked.iter().position(|p| p.j.id == sid) else { return };
        let next = self.parked.remove(i);
        self.park();
        self.s = Some(next);
        if self.split.as_deref() == Some(sid) { self.split = None; }
        self.attachments.clear();
        self.prompt.update(cx, |t, cx| t.reset_with(cx));
        self.republish();
        self.log.scroll_to_bottom();
        cx.notify();
    }

    fn close_tab(&mut self, sid: &str, cx: &mut Context<Self>) {
        if self.s.as_ref().is_some_and(|s| s.j.id == sid) {
            self.close_session();
            if let Some(next) = self.tab_ids.last().cloned() { self.switch_to(&next, cx); }
        } else if let Some(i) = self.parked.iter().position(|p| p.j.id == sid) {
            for t in self.parked.remove(i).tasks { t.abort(); }
            self.tab_ids.retain(|t| t != sid);
            if self.split.as_deref() == Some(sid) { self.split = None; }
        }
        cx.notify();
    }

    /// Run `f` with the session `sid` as the showing one, whether it is showing or parked.
    fn with_sess<R>(&mut self, sid: &str, f: impl FnOnce(&mut Self) -> R) -> Option<R> {
        if self.s.as_ref().is_some_and(|s| s.j.id == sid) { return Some(f(self)); }
        let i = self.parked.iter().position(|p| p.j.id == sid)?;
        let p = self.parked.remove(i);
        let prev = self.s.replace(p);
        let r = f(self);
        if let Some(p) = std::mem::replace(&mut self.s, prev) { self.parked.insert(i.min(self.parked.len()), p); }
        Some(r)
    }

    /// Remember each open chat's text so old sessions can be found by what was said in them.
    fn persist_index(&mut self) {
        let mut changed = false;
        for s in self.s.iter().chain(self.parked.iter()) {
            let t: Vec<String> = s.lines.iter().filter_map(|l| match l { Line::Msg { text, who, .. } if who != "!" => Some(text.clone()), Line::Chat { text, .. } => Some(text.clone()), _ => None }).collect();
            if !t.is_empty() { self.index.insert(s.j.id.clone(), extras::clip(t.join("\n"))); changed = true; }
        }
        if changed {
            let keep: HashSet<&str> = self.history.iter().map(|h| h.joined.id.as_str()).collect();
            self.index.retain(|k, _| keep.contains(k.as_str()));
            extras::save_index(&self.index);
        }
    }

    fn on_event(&mut self, sid: &str, e: Ev) {
        let showing = self.s.as_ref().is_some_and(|s| s.j.id == sid);
        let back = self.s.as_ref().map(|s| s.j.id.clone()).unwrap_or_default();
        let (kind, text) = (e.kind.clone(), e.text.clone());
        let started = self.with_sess(sid, |t| {
            t.on_event_in(sid, e);
            t.s.as_mut().and_then(|s| s.run_started.take_if(|_| matches!(kind.as_str(), "done" | "error")))
        });
        if let Some((link, host)) = self.carry_in.take() {
            let (server, token, tx) = (self.account.as_ref().map(|a| a.server.clone()).unwrap_or_default(), self.token(), self.tx.clone());
            let name = self.account.as_ref().map(|a| a.name.clone()).unwrap_or_default();
            self.rt.spawn(async move { let r = api::join(&server, &token, &link, &name).await; let _ = tx.send(Msg::Carried(r, server, name, back, host)).await; });
        }
        // A run that took a while and ended while you were elsewhere is worth a nudge. Quick ones are replays of old history.
        if let Some(Some(t0)) = started && t0.elapsed() > Duration::from_secs(4) && (!showing || !self.focused) {
            let agent = self.history.iter().find(|h| h.joined.id == sid).map(|h| capital(&h.joined.agent)).unwrap_or_default();
            let body = if kind == "error" { format!("{agent} hit an error: {}", text.unwrap_or_default()) } else { format!("{agent} finished") };
            notify("manybots", &body);
        }
        if showing { self.log.scroll_to_bottom(); }
    }

    fn on_event_in(&mut self, sid: &str, e: Ev) {
        if e.kind == "gone" && self.s.as_ref().is_some_and(|s| s.j.id == sid) {
            history::remove(&mut self.history, sid);
            self.close_session();
            self.err = "That session has ended.".into();
            return;
        }
        if e.kind == "carry" {
            // The host started a new session and carried the old one's guests over: this invite is for us if it names our member id.
            let fresh = e.ts.is_some_and(|t| history::now().saturating_sub(t) < 120_000); // a replayed old event has an expired invite
            if let (Some(s), true, Some(tok)) = (&self.s, fresh, e.text.as_deref()) {
                if s.j.role != "owner" && e.target.as_deref() == Some(s.j.mid.as_str()) {
                    self.carry_in = Some((format!("manybots://join/{tok}"), e.who.clone().unwrap_or_else(|| "The host".into())));
                }
            }
            return;
        }
        let Some(s) = &mut self.s else { return };
        if s.j.id != sid { return; }
        let agent = s.j.agent.clone();
        let e_kind = e.kind.clone();
        match e.kind.as_str() {
            "archive" => { s.archived = true; s.busy = false; s.proposals.clear(); }
            "proposal" => s.proposals.push(e),
            "resolved" => s.proposals.retain(|p| p.id != e.id),
            "agent" => match s.lines.last_mut() {
                Some(Line::Msg { who, text, mid: None }) if *who == agent => text.push_str(&e.text.unwrap_or_default()),
                _ => s.lines.push(Line::Msg { who: agent, text: e.text.unwrap_or_default(), mid: None }),
            },
            "usage" => if let Some(u) = e.usage {
                s.stats.add(&u);
                if self.budget.exceeded(cost_of(&s.stats), pct_of(&s.stats)) && !s.warned {
                    s.warned = true;
                    let (v, unit) = (self.budget.limit, |v: f64| self.budget.unit(v));
                    self.err = if self.budget.stop { format!("Budget reached ({}). Prompts are blocked until you raise the limit in Usage.", unit(v)) }
                        else { format!("Budget warning: this session has reached {}.", unit(v)) };
                    if self.budget.stop { runner::stop(&s.j.id); s.queue.clear(); }
                    if !self.focused { notify("manybots budget", &self.err); }
                }
            },
            "user" => {
                s.busy = !s.archived;
                s.run_started = Some(Instant::now());
                s.stats.last_who = e.who.clone().unwrap_or_default();
                let text = e.text.unwrap_or_default();
                history::set_title(&mut self.history, sid, &text);
                s.lines.push(Line::Msg { who: e.who.unwrap_or_default(), text, mid: e.mid });
            }
            "chat" => s.lines.push(Line::Chat { who: e.who.unwrap_or_default(), text: e.text.unwrap_or_default(), mid: e.mid }),
            "join" => {
                let who = e.who.unwrap_or_default();
                s.lines.push(Line::Note(format!("{who} joined")));
                let plain = base(&who).to_string();
                if !s.members.contains(&plain) { s.members.push(plain); }
                if s.room.runner.is_empty() { s.room.runner = e.runner.unwrap_or_default(); }
                if let (Some(mid), Some(url)) = (e.mid, e.image)
                    && s.images.get(&mid) != Some(&url)
                {
                    s.images.insert(mid.clone(), url.clone());
                    let (tx, sid) = (self.tx.clone(), sid.to_string());
                    self.rt.spawn(async move {
                        if let Some(img) = auth::member_avatar(&url).await {
                            let _ = tx.send(Msg::Avatar(sid, mid, img)).await;
                        }
                    });
                }
            }
            "tool" => {
                let t = Tool {
                    id: e.id.unwrap_or_default(), name: e.name.unwrap_or_default(), summary: e.text.unwrap_or_default(),
                    status: e.status.unwrap_or_default(), detail: e.detail.unwrap_or_default(),
                };
                match s.lines.iter_mut().rev().take(60).find_map(|l| match l { Line::Tool(x) if x.id == t.id => Some(x), _ => None }) {
                    Some(x) => *x = t,
                    None => s.lines.push(Line::Tool(t)),
                }
            }
            "files" => if let Some(f) = e.files {
                for c in &f { s.verdict.remove(&c.path); }
                s.lines.push(Line::Files(e.id.unwrap_or_default(), f));
            },
            "catalog" => s.catalog = e.catalog,
            "done" => {
                s.busy = false;
                // the next queued prompt starts now, unless the spend limit says stop
                if !s.queue.is_empty() && !s.archived && !(self.budget.stop && self.budget.exceeded(cost_of(&s.stats), pct_of(&s.stats))) {
                    let next = s.queue.remove(0);
                    let (api, tx) = (s.api.clone(), self.tx.clone());
                    self.rt.spawn(async move { if let Err(e) = api.send(&next, false).await { let _ = tx.send(Msg::Err(e)).await; } });
                }
            }
            "error" => { s.busy = false; s.lines.push(Line::Msg { who: "!".into(), text: e.text.unwrap_or_default(), mid: None }) }
            _ => {}
        }
        if matches!(e_kind.as_str(), "done" | "archive") { self.persist_index(); }
    }

    fn toggle_theme_menu(&mut self, cx: &mut Context<Self>) {
        if self.theme_menu { self.close_theme_menu(true, cx); } else { self.usage_open = false; self.tools_open = false; self.theme_saved = (theme::family(), theme::mode()); self.theme_menu = true; cx.notify(); }
    }

    /// Closing without a pick undoes the hover preview.
    fn close_theme_menu(&mut self, revert: bool, cx: &mut Context<Self>) {
        if revert { theme::set_family(self.theme_saved.0); theme::set_mode(self.theme_saved.1); }
        self.theme_menu = false;
        cx.notify();
    }

    fn toggle_tools(&mut self, cx: &mut Context<Self>) {
        if self.theme_menu { self.close_theme_menu(true, cx); }
        self.usage_open = false;
        self.tools_open = !self.tools_open;
        cx.notify();
    }

    fn toggle_usage(&mut self, cx: &mut Context<Self>) {
        if self.theme_menu { self.close_theme_menu(true, cx); }
        self.tools_open = false;
        self.usage_open = !self.usage_open;
        cx.notify();
    }

    fn pick_theme(&mut self, i: usize, cx: &mut Context<Self>) {
        theme::set_family(i);
        theme::save();
        self.theme_saved = (i, theme::mode());
        self.close_theme_menu(false, cx);
    }

    fn server_url(&self, cx: &App) -> String {
        self.account.as_ref().map(|a| a.server.clone()).unwrap_or_else(|| self.server.read(cx).text())
    }

    fn token(&self) -> String { self.account.as_ref().map(|a| a.token.clone()).unwrap_or_default() }

    /// Sign-in happens on the relay's web page (Clerk). It hands back a one-time code, by deep link or by paste.
    fn sign_in_browser(&mut self, cx: &mut Context<Self>) {
        let server = self.server.read(cx).text().trim().trim_end_matches('/').to_string();
        if let Some(t) = self.signin_wait.take() { t.abort(); } // pressing it twice replaces the first wait
        let (tx, rt) = (self.tx.clone(), self.rt.clone());
        let (url_tx, url_rx) = async_channel::bounded::<String>(1);
        self.signin_wait = Some(rt.spawn(async move {
            let h = match auth::listen().await {
                Ok(h) => h,
                Err(e) => { let _ = tx.send(Msg::Err(format!("could not start sign-in: {e}"))).await; return; }
            };
            let _ = url_tx.send(format!("{server}/auth/desktop?port={}&state={}", h.port, h.state)).await;
            match auth::wait_for_code(h, &server, std::time::Duration::from_secs(300)).await {
                Some(code) => { let _ = tx.send(Msg::Account(auth::exchange(&server, &code).await)).await; }
                None => { let _ = tx.send(Msg::Err("Sign-in timed out. Press Sign in again.".into())).await; }
            }
        }));
        cx.spawn(async move |_, cx| { if let Ok(url) = url_rx.recv().await { let _ = cx.update(|cx| cx.open_url(&url)); } }).detach();
    }

    fn redeem(&mut self, server: String, code: String) {
        let tx = self.tx.clone();
        self.rt.spawn(async move { let _ = tx.send(Msg::Account(auth::exchange(&server, &code).await)).await; });
    }

    fn redeem_pasted(&mut self, cx: &mut Context<Self>) {
        let text = self.code.read(cx).text();
        let Some(code) = auth::code_of(&text) else { self.err = "That does not look like a sign-in code.".into(); return cx.notify(); };
        let (server, tx) = (self.server.read(cx).text(), self.tx.clone());
        self.rt.spawn(async move { let _ = tx.send(Msg::Account(auth::exchange(&server, &code).await)).await; });
    }

    /// Clear local history, usage and settings. The sign-in is kept.
    fn clear_local(&mut self, cx: &mut Context<Self>) {
        self.close_all();
        history::wipe();
        usage::reset();
        models::reset();
        theme::set_family(0);
        theme::set_mode(theme::Mode::System);
        self.history.clear();
        self.confirm_clear = false;
        self.err.clear();
        cx.notify();
    }

    fn sign_out(&mut self, cx: &mut Context<Self>) {
        auth::clear();
        self.close_all();
        self.account = None;
        cx.notify();
    }
    fn ready(&self, agent: &str) -> bool { self.status.get(agent) == Some(&Status::Ready) }

    /// Create is two steps when there are teammates in a session you have open: first ask, then `create_now`.
    fn create(&mut self, cx: &mut Context<Self>) {
        match self.carry_offer() {
            Some((_, title, names)) => { self.carry_prompt = Some((title, names)); cx.notify(); }
            None => self.create_now(false, cx),
        }
    }

    /// Your most recent open session with teammates in it: its guests could come along to the next one.
    fn carry_offer(&self) -> Option<(Api, String, Vec<String>)> {
        self.s.iter().chain(self.parked.iter().rev()).filter(|s| s.j.role == "owner" && !s.archived).find_map(|s| {
            let names: Vec<String> = s.room.members.iter().filter(|m| m.mid != s.j.mid && (m.role == "editor" || m.role == "viewer")).map(|m| base(&m.name).to_string()).collect();
            let title = self.history.iter().find(|h| h.joined.id == s.j.id).map(|h| h.title.clone()).filter(|t| !t.is_empty()).unwrap_or_else(|| format!("{} session", capital(&s.j.agent)));
            (!names.is_empty()).then(|| (s.api.clone(), title, names))
        })
    }

    fn create_now(&mut self, carry: bool, cx: &mut Context<Self>) {
        self.carry_api = if carry { self.carry_offer().map(|(a, ..)| a) } else { None };
        self.carry_prompt = None;
        if !self.ready(self.agent) {
            self.err = format!("{} is {} on this machine; the host runs the agent", self.agent,
                self.status.get(self.agent).map_or("still being checked", |s| s.label()));
            return cx.notify();
        }
        let (server, token, agent, mode, tx) = (self.server_url(cx), self.token(), self.agent, self.mode, self.tx.clone());
        let owner = self.account.as_ref().map(|a| a.name.clone()).unwrap_or_default();
        self.rt.spawn(async move { let r = api::create(&server, &token, agent, mode).await; let _ = tx.send(Msg::Joined(r, server, owner)).await; });
    }

    fn join(&mut self, cx: &mut Context<Self>) {
        let (server, token, link, name, tx) = (self.server_url(cx), self.token(), self.link.read(cx).text(), self.name.read(cx).text(), self.tx.clone());
        self.rt.spawn(async move { let r = api::join(&server, &token, &link, &name).await; let _ = tx.send(Msg::Joined(r, server, name)).await; });
    }

    fn reopen(&mut self, i: usize, cx: &mut Context<Self>) {
        let Some(e) = self.history.get(i).cloned() else { return };
        self.open_session((&e.joined).into(), e.server, e.name, cx);
    }

    fn attach_files(&mut self, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions { files: true, directories: false, multiple: true, prompt: Some("Attach".into()) });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = rx.await {
                let _ = this.update(cx, |t, cx| {
                    for p in paths { if !t.attachments.contains(&p) && t.attachments.len() < 10 { t.attachments.push(p); } }
                    cx.notify();
                });
            }
        }).detach();
    }

    fn choose_folder(&mut self, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions { files: false, directories: true, multiple: false, prompt: Some("Work in this folder".into()) });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = rx.await {
                if let Some(dir) = paths.into_iter().next() {
                    let _ = this.update(cx, |t, cx| { *t.folder.lock().unwrap() = Some(dir.clone()); Root::discover(&t.rt, &t.tx, Some(dir)); cx.notify(); });
                }
            }
        }).detach();
    }

    fn folder_label(&self) -> String {
        match self.folder.lock().unwrap().as_ref() {
            Some(p) => p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.display().to_string()),
            None => "temporary folder".into(),
        }
    }

    fn people(&self) -> Vec<String> {
        let Some(s) = &self.s else { return vec![] };
        let mut v: Vec<String> = s.members.iter().filter(|m| **m != s.me).map(|m| tag(m)).collect();
        v.push(s.j.agent.clone());
        v.dedup();
        v
    }

    /// Slash/skill picker or @-people picker, depending on what is being typed.
    fn suggestions(&self, cx: &App) -> (bool, Vec<(String, String)>) {
        let Some(s) = &self.s else { return (false, vec![]) };
        let text = self.prompt.read(cx).text();
        let sigil = match s.j.agent.as_str() { "claude" | "antigravity" => '/', _ => '$' };
        if text.starts_with(sigil) && !text.contains(char::is_whitespace) {
            let (cat, _) = self.catalog();
            let list = cat.commands;
            let q = text.to_lowercase();
            let mut v: Vec<&Cmd> = list.iter().filter(|c| c.name.to_lowercase().contains(&q)).collect();
            v.sort_by_key(|c| !c.name.to_lowercase().starts_with(&q));
            return (true, v.into_iter().take(7).map(|c| (c.name.clone(), c.desc.clone())).collect());
        }
        if let Some(last) = text.rsplit(char::is_whitespace).next() {
            if last.starts_with('@') && !text.ends_with(char::is_whitespace) {
                let q = last[1..].to_lowercase();
                let v = self.people().into_iter().filter(|p| p.to_lowercase().starts_with(&q) && p.to_lowercase() != q)
                    .take(6).map(|p| { let d = if p == s.j.agent { "the agent" } else { "teammate" }; (format!("@{p}"), d.to_string()) }).collect();
                return (false, v);
            }
        }
        (false, vec![])
    }

    /// Up / Down walk the suggestion picker when it is open, and otherwise your earlier prompts.
    fn on_key(&mut self, k: Nav, window: &mut Window, cx: &mut Context<Self>) {
        match k {
            Nav::Up | Nav::Down => {
                let n = self.suggestions(cx).1.len();
                if n > 0 {
                    self.sugg_sel = if k == Nav::Up { (self.sugg_sel + n - 1) % n } else { (self.sugg_sel + 1) % n };
                } else {
                    self.recall(k == Nav::Up, cx);
                }
            }
            Nav::Esc => {
                if self.controls_menu.is_some() { self.controls_menu = None; }
                else if self.model_menu.is_some() { self.model_menu = None; }
                else if self.theme_menu { self.close_theme_menu(true, cx); }
                else if self.palette_open { self.toggle_palette(window, cx); }
                else if self.git_open { self.toggle_git(window, cx); }
                else if self.find_open { self.toggle_find(window, cx); }
                else if self.tools_open { self.tools_open = false; }
                else if self.usage_open { self.usage_open = false; }
                else { self.sugg_sel = 0; }
            }
            Nav::Stop => self.stop_run(),
            Nav::Terminal => self.toggle_terminal(window, cx),
            Nav::Tools => self.toggle_tools(cx),
            Nav::Usage => self.toggle_usage(cx),
            Nav::Back => self.go_home(cx),
            Nav::PageUp | Nav::PageDown => {
                let (off, max) = (self.log.offset(), self.log.max_offset().height);
                let step = if k == Nav::PageUp { px(420.) } else { px(-420.) };
                self.log.set_offset(point(off.x, (off.y + step).clamp(-max, px(0.))));
            }
        }
        cx.notify();
    }

    /// Open the browser window, or bring it forward if it is already open.
    /// Open the browser window, or bring it forward if it is already open.
    #[cfg(not(target_os = "macos"))]
    fn open_browser(&mut self, cx: &mut Context<Self>) { cx.open_url("https://duckduckgo.com"); } // the in-app browser is macOS only

    #[cfg(target_os = "macos")]
    fn open_browser(&mut self, cx: &mut Context<Self>) {
        if let Some(h) = self.browser {
            if h.update(cx, |_, w, _| w.activate_window()).is_ok() { return; }
        }
        let bounds = Bounds::centered(None, size(px(1040.), px(720.)), cx);
        let opened = cx.open_window(WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds)),
            window_min_size: Some(size(px(760.), px(360.))),
            titlebar: Some(TitlebarOptions { title: Some("manybots browser".into()), appears_transparent: true, traffic_light_position: Some(point(px(18.), px(18.))) }),
            ..Default::default()
        }, |window, cx| { let tx = self.tx.clone(); cx.new(move |cx| browser::BrowserView::new(window, cx, tx)) });
        match opened { Ok(h) => self.browser = Some(h), Err(e) => self.err = format!("Could not open the browser: {e}") }
    }

    /// Start another shell in the working folder and switch to it.
    fn new_term(&mut self, window: &Window, cx: &mut Context<Self>) {
        let cwd = self.folder.lock().unwrap().clone().unwrap_or_else(|| std::path::PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into())));
        let cols = (((window.viewport_size().width / px(1.)) - 40.) / terminal::CELL_W).max(20.) as u16;
        let (wake, woke) = async_channel::unbounded::<()>();
        match terminal::Terminal::new(cwd, cols, TERM_ROWS, wake) {
            Ok(t) => {
                self.terms.push(t);
                self.term_cur = self.terms.len() - 1;
                cx.spawn(async move |this, cx| {
                    while woke.recv().await.is_ok() {
                        while woke.try_recv().is_ok() {} // many bursts, one redraw
                        if this.update(cx, |_, cx| cx.notify()).is_err() { break; }
                    }
                }).detach();
            }
            Err(e) => { self.err = format!("Could not start a shell: {e}"); }
        }
    }

    fn close_term(&mut self, i: usize, window: &mut Window, cx: &mut Context<Self>) {
        if i < self.terms.len() { self.terms.remove(i); }
        self.term_cur = self.term_cur.min(self.terms.len().saturating_sub(1));
        if self.terms.is_empty() { self.toggle_terminal(window, cx); } else { cx.notify(); }
    }

    /// Show or hide the terminal. The first shell starts the first time, in the working folder.
    fn toggle_terminal(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.s.is_none() { return; }
        self.term_open = !self.term_open;
        if self.term_open {
            if self.terms.is_empty() { self.new_term(window, cx); }
            if self.terms.is_empty() { self.term_open = false; }
            window.focus(&self.term_focus);
        } else {
            let h = self.prompt.focus_handle(cx);
            window.focus(&h);
        }
        cx.notify();
    }

    /// A code block's Run button: type the command into the current shell and press Enter.
    fn run_in_terminal(&mut self, code: &str, window: &mut Window, cx: &mut Context<Self>) {
        if !self.term_open { self.toggle_terminal(window, cx); }
        if let Some(t) = self.terms.get(self.term_cur) {
            t.write(format!("{}\r", code.trim_end().replace('\n', "\r")).into_bytes());
        }
        window.focus(&self.term_focus);
        cx.notify();
    }

    /// Keystrokes while the terminal has focus go to the shell as the bytes a terminal would send.
    fn term_key(&mut self, e: &gpui::KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let (k, m) = (&e.keystroke, &e.keystroke.modifiers);
        cx.stop_propagation();
        // macOS: Cmd+C / V / J. Elsewhere Ctrl+Shift+C / V / J, because plain Ctrl+C must reach the shell.
        if if cfg!(target_os = "macos") { m.platform } else { m.control && m.shift } {
            match k.key.as_str() {
                "v" => if let Some(t) = cx.read_from_clipboard().and_then(|c| c.text()) { if let Some(term) = self.terms.get(self.term_cur) { term.write(t.replace('\n', "\r").into_bytes()); } },
                "c" => if let Some(t) = self.terms.get(self.term_cur).and_then(|t| t.selection_text()) { cx.write_to_clipboard(ClipboardItem::new_string(t)); },
                "j" => self.toggle_terminal(window, cx),
                _ => {}
            }
            return;
        }
        let Some(term) = self.terms.get(self.term_cur) else { return };
        let seq: Option<Vec<u8>> = match k.key.as_str() {
            "enter" => Some(b"\r".to_vec()), "backspace" => Some(vec![0x7f]), "escape" => Some(vec![0x1b]),
            "tab" => Some(if m.shift { b"\x1b[Z".to_vec() } else { b"\t".to_vec() }),
            "up" => Some(b"\x1b[A".to_vec()), "down" => Some(b"\x1b[B".to_vec()), "right" => Some(b"\x1b[C".to_vec()), "left" => Some(b"\x1b[D".to_vec()),
            "home" => Some(b"\x1b[H".to_vec()), "end" => Some(b"\x1b[F".to_vec()), "delete" => Some(b"\x1b[3~".to_vec()),
            "pageup" => Some(b"\x1b[5~".to_vec()), "pagedown" => Some(b"\x1b[6~".to_vec()),
            key if m.control && key.len() == 1 && key.as_bytes()[0].is_ascii_alphabetic() => Some(vec![key.as_bytes()[0].to_ascii_lowercase() & 0x1f]),
            _ => k.key_char.as_ref().map(|c| { let mut v = if m.alt { vec![0x1b] } else { vec![] }; v.extend(c.as_bytes()); v }),
        };
        if let Some(bytes) = seq { term.write(bytes); }
        cx.notify();
    }

    /// The terminal drawn under the chat. Each screen row is one line of coloured Menlo text.
    fn term_panel(&mut self, dark: bool, window: &Window, cx: &mut Context<Self>) -> gpui::Div {
        let cols = (((window.viewport_size().width / px(1.)) - 40.) / terminal::CELL_W).max(20.) as u16;
        for t in &mut self.terms { t.resize(cols, TERM_ROWS); }
        let mut screen = div().flex().flex_col().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(fg()));
        if let Some(t) = self.terms.get(self.term_cur) {
            for row in t.rows(dark) {
                let hl: Vec<_> = row.runs.into_iter().filter(|(_, f, b, bold)| f.is_some() || b.is_some() || *bold).map(|(r, f, b, bold)| (r, HighlightStyle {
                    color: f.map(|c| rgb(c).into()), background_color: b.map(|c| rgb(c).into()), font_weight: bold.then_some(FontWeight::BOLD), ..Default::default()
                })).collect();
                screen = screen.child(div().h(px(terminal::CELL_H)).whitespace_nowrap().child(StyledText::new(row.text).with_highlights(hl)));
            }
        }
        let height = TERM_BAR + 16. + TERM_ROWS as f32 * terminal::CELL_H;
        div().h(px(height)).flex_none().flex().flex_col().border_t_1().border_color(rgb(border())).bg(rgb(surface()))
            .child(div().h(px(TERM_BAR)).px_5().flex().items_center().justify_between().border_b_1().border_color(rgb(border()))
                .child({
                    let mut tabs = div().flex().items_center().gap_1().text_size(px(12.)).child(icon("code-bracket-square", muted()));
                    for i in 0..self.terms.len() {
                        let on = i == self.term_cur;
                        tabs = tabs.child(div().id(SharedString::from(format!("term-tab-{i}"))).h(px(22.)).pl_2().pr_1().flex().items_center().gap_1().rounded(px(4.)).cursor_pointer()
                            .text_color(rgb(if on { fg() } else { muted() })).when(on, |d| d.bg(rgb(raised())))
                            .child(format!("Shell {}", i + 1))
                            .on_click(cx.listener(move |t, _, w, cx| { t.term_cur = i; w.focus(&t.term_focus); cx.notify(); }))
                            .child(div().id(SharedString::from(format!("term-tab-x-{i}"))).size(px(16.)).flex().items_center().justify_center().rounded(px(3.)).hover(|s| s.bg(rgb(border())))
                                .child(icon("x-mark", muted()))
                                .on_click(cx.listener(move |t, _, w, cx| { cx.stop_propagation(); t.close_term(i, w, cx); }))));
                    }
                    tabs.child(div().id("term-new").size(px(22.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                        .text_color(rgb(muted())).child("+").on_click(cx.listener(|t, _, w, cx| { t.new_term(w, cx); w.focus(&t.term_focus); cx.notify(); })))
                })
                .child(div().flex().items_center().gap_3().text_size(px(11.)).text_color(rgb(faint())).child(keys(if cfg!(target_os = "macos") { "Cmd+J to hide" } else { "Ctrl+Shift+J to hide" }))
                    .child(div().id("term-x").size(px(20.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                        .child(icon("x-mark", muted())).on_click(cx.listener(|t, _, w, cx| t.toggle_terminal(w, cx))))))
            .child(div().id("term").track_focus(&self.term_focus).flex_1().min_h_0().px_5().py_2().overflow_hidden()
                .on_key_down(cx.listener(|t, e, w, cx| t.term_key(e, w, cx)))
                .on_mouse_down(gpui::MouseButton::Left, cx.listener(|t, _, w, _| w.focus(&t.term_focus)))
                .on_scroll_wheel(cx.listener(|t, e: &gpui::ScrollWheelEvent, _, cx| {
                    let lines = (e.delta.pixel_delta(px(terminal::CELL_H)).y / px(terminal::CELL_H)).round() as i32;
                    if let Some(term) = t.terms.get(t.term_cur) { term.scroll(lines); }
                    cx.notify();
                }))
                .child(screen))
    }

    /// Cut off the running prompt. Only the machine running the agent can.
    fn stop_run(&mut self) {
        if let Some(s) = &self.s { if s.busy && (s.j.mode == "local" || s.room.runner == s.j.mid) { runner::stop(&s.j.id); } }
    }

    fn open_controls(&mut self, agent: &str, cx: &mut Context<Self>) {
        let text = models::notes(agent);
        self.controls_menu = None; // so setting the text below does not write it back to the wrong agent
        self.notes.update(cx, |t, cx| t.set_text(&text, cx));
        self.controls_menu = Some(agent.to_string());
        cx.notify();
    }

    fn add_dir(&mut self, agent: &str, cx: &mut Context<Self>) {
        let agent = agent.to_string();
        let rx = cx.prompt_for_paths(PathPromptOptions { files: false, directories: true, multiple: true, prompt: Some("Let the agent see this folder".into()) });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = rx.await {
                let _ = this.update(cx, |_, cx| {
                    let mut v = models::dirs(&agent);
                    for p in paths { let p = p.display().to_string(); if !v.contains(&p) { v.push(p); } }
                    models::set_dirs(&agent, &v);
                    cx.notify();
                });
            }
        }).detach();
    }

    /// Older prompts you sent from here. Only starts from an empty box, so it never eats text you are typing.
    fn recall(&mut self, older: bool, cx: &mut Context<Self>) {
        let n = self.prompt_hist.len();
        if n == 0 { return; }
        let next = match (self.hist_pos, older) {
            (None, true) if self.prompt.read(cx).text().is_empty() => Some(n - 1),
            (Some(p), true) => Some(p.saturating_sub(1)),
            (Some(p), false) if p + 1 < n => Some(p + 1),
            (Some(_), false) => None,
            _ => return,
        };
        let text = next.map(|p| self.prompt_hist[p].clone()).unwrap_or_default();
        self.hist_pos = next;
        self.recalling = true;
        self.prompt.update(cx, |t, cx| t.set_text(&text, cx));
    }

    fn apply(&mut self, i: usize, cx: &mut Context<Self>) {
        let (is_cmd, items) = self.suggestions(cx);
        let Some((item, _)) = items.get(i).cloned() else { return };
        let text = self.prompt.read(cx).text();
        let new = if is_cmd { format!("{item} ") } else {
            let cut = text.rfind(char::is_whitespace).map(|p| p + 1).unwrap_or(0);
            format!("{}{item} ", &text[..cut])
        };
        self.prompt.update(cx, |t, cx| t.set_text(&new, cx));
    }

    fn send(&mut self, cx: &mut Context<Self>) {
        let text = self.prompt.read(cx).text();
        let people = self.people();
        let Some(s) = &self.s else { return };
        if s.archived { return; }
        let text = text.trim().to_string();
        if text.is_empty() { return; }
        // "@bob ..." talks to a teammate; anything else is a prompt for the agent.
        let chat = text.starts_with('@') && mentions(&text, &people).first()
            .is_some_and(|(r, who)| r.start == 0 && *who != s.j.agent);
        let hold = !chat && s.busy && s.j.role == "owner"; // the agent is busy: this prompt waits in the queue
        if !chat {
            if self.budget.stop && self.budget.exceeded(cost_of(&s.stats), pct_of(&s.stats)) {
                self.err = format!("Budget reached ({}). Raise the limit in Usage to keep prompting.", self.budget.unit(self.budget.limit));
                return cx.notify();
            }
            if s.j.role == "viewer" {
                self.err = "This link is watch-only. Start with @name to message someone.".into();
                return cx.notify();
            }
            if s.j.mode == "local" && !self.ready(&s.j.agent) {
                self.err = format!("local mode runs {} on your machine, but it is {}", s.j.agent,
                    self.status.get(&s.j.agent).map_or("still being checked", |s| s.label()));
                return cx.notify();
            }
        }
        self.err.clear();
        if !chat && self.prompt_hist.last() != Some(&text) { self.prompt_hist.push(text.clone()); self.prompt_hist.truncate(50); }
        self.hist_pos = None;
        s.local.lock().unwrap().typed = None;
        self.prompt.update(cx, |t, cx| t.reset_with(cx));
        // Attachments travel as absolute paths in the prompt. The agent reads them from this machine.
        let text = if chat || self.attachments.is_empty() { text } else {
            let list: Vec<String> = self.attachments.drain(..).map(|p| p.display().to_string()).collect();
            format!("{text}\n\nAttached files:\n{}", list.join("\n"))
        };
        let (api, tx) = (s.api.clone(), self.tx.clone());
        if hold {
            if let Some(s) = &mut self.s { s.queue.push(text); }
            return cx.notify();
        }
        self.rt.spawn(async move { if let Err(e) = api.send(&text, chat).await { let _ = tx.send(Msg::Err(e)).await; } });
    }

    fn control(&self, action: &'static str, mid: String, id: String) {
        let Some(s) = &self.s else { return };
        let (api, tx) = (s.api.clone(), self.tx.clone());
        self.rt.spawn(async move {
            if let Err(e) = api.control(action, &mid, &id).await { let _ = tx.send(Msg::Err(e)).await; }
        });
    }

    fn share(&mut self, cx: &mut Context<Self>) {
        let Some(s) = &mut self.s else { return };
        if !s.confirming_share {
            s.confirming_share = true;
            cx.notify();
            return;
        }
        s.confirming_share = false;
        let (api, tx, mins) = (s.api.clone(), self.tx.clone(), self.link_mins);
        self.rt.spawn(async move { let _ = tx.send(Msg::Share(api.sid.clone(), api.share(mins).await)).await; });
        cx.notify();
    }

    fn invite(&mut self) {
        let Some(s) = &self.s else { return };
        let (api, role, tx, mins) = (s.api.clone(), s.inv_role, self.tx.clone(), self.link_mins);
        self.rt.spawn(async move { let _ = tx.send(Msg::Link(api.invite(role, mins).await)).await; });
    }
}

// ---------- building blocks ----------

fn dot(color: u32) -> gpui::Div { div().size(px(7.)).flex_none().rounded_full().bg(rgb(color)) }

fn label(t: &str) -> gpui::Div {
    div().text_size(px(12.)).text_color(rgb(muted())).font_weight(FontWeight::MEDIUM).child(t.to_string())
}

fn controls_button(agent: &'static str, cx: &mut Context<Root>) -> gpui::Stateful<gpui::Div> {
    quiet("controls-btn", "Controls").on_click(cx.listener(move |t, _, _, cx| t.open_controls(agent, cx)))
}

/// Everything about how the agent runs on this computer that is not the model: mode, limits, extra folders, standing instructions.
fn controls_menu(r: &Root, agent: &str, window: &Window, cx: &mut Context<Root>) -> gpui::Div {
    let plan = models::plan(agent);
    let turns = models::turns(agent);
    let minutes = models::timeout_min();
    let a0 = agent.to_string();
    let step = |id: &'static str, text: &'static str, cx: &mut Context<Root>, f: fn(&str, u64)| {
        let a = a0.clone();
        div().id(id).size(px(26.)).flex().items_center().justify_center().rounded(px(R)).border_1().border_color(rgb(border())).cursor_pointer()
            .hover(|s| s.bg(rgb(raised()))).child(text).on_click(cx.listener(move |_, _, _, cx| { f(&a, 0); cx.notify(); }))
    };
    let mode_opts = [("normal", "Normal".to_string()), ("plan", "Plan only".to_string())];
    let mode = div().flex().flex_col().gap_2().child(label("Mode"))
        .child(segment("ctl-mode", &mode_opts, if plan { "plan" } else { "normal" }, cx, |t, k| {
            if let Some(a) = t.controls_menu.clone() { models::set_plan(&a, k == "plan"); }
        }))
        .child(div().text_size(px(12.)).text_color(rgb(muted())).child(if plan { "The agent reads and plans but changes nothing." } else { "The agent works within the access level you chose." }));
    let limits = div().flex().flex_col().gap_3().child(label("Limits"))
        .child(div().flex().items_center().justify_between()
            .child(div().flex().flex_col().child(div().child("Time limit")).child(div().text_size(px(11.)).text_color(rgb(faint())).child("A prompt is stopped after this long")))
            .child(div().flex().items_center().gap_2()
                .child(step("min-", "−", cx, |_, _| models::set_timeout_min(models::timeout_min().saturating_sub(5))))
                .child(div().w(px(56.)).flex().justify_center().child(format!("{minutes} min")))
                .child(step("min+", "+", cx, |_, _| models::set_timeout_min(models::timeout_min() + 5)))))
        .when(agent == "claude", |d| d.child(div().flex().items_center().justify_between()
            .child(div().flex().flex_col().child(div().child("Max turns")).child(div().text_size(px(11.)).text_color(rgb(faint())).child("Tool rounds per prompt")))
            .child(div().flex().items_center().gap_2()
                .child(step("turn-", "−", cx, |a, _| models::set_turns(a, models::turns(a).saturating_sub(5))))
                .child(div().w(px(56.)).flex().justify_center().child(if turns == 0 { "No limit".to_string() } else { turns.to_string() }))
                .child(step("turn+", "+", cx, |a, _| models::set_turns(a, models::turns(a) + 5))))));
    let mut folders = div().flex().flex_col().gap_2().child(label("Extra folders"));
    for (i, d) in models::dirs(agent).into_iter().enumerate() {
        let (a, d2) = (agent.to_string(), d.clone());
        folders = folders.child(div().flex().items_center().gap_2()
            .child(div().flex_1().min_w_0().truncate().font_family(CHAT_FONT).text_size(px(12.)).child(d))
            .child(div().id(SharedString::from(format!("dir-x-{i}"))).size(px(22.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                .child(icon("x-mark", muted())).on_click(cx.listener(move |_, _, _, cx| { let mut v = models::dirs(&a); v.retain(|x| *x != d2); models::set_dirs(&a, &v); cx.notify(); }))));
    }
    let a1 = agent.to_string();
    folders = folders.child(div().flex().child(quiet("dir-add", "Add folder").on_click(cx.listener(move |t, _, _, cx| t.add_dir(&a1, cx)))))
        .child(div().text_size(px(11.)).text_color(rgb(faint())).child("The agent can read these as well as the working folder."));
    let notes = div().flex().flex_col().gap_2().child(label("Standing instructions"))
        .child(framed(&r.notes, window, cx))
        .child(div().text_size(px(11.)).text_color(rgb(faint())).child("Added to every prompt on this computer."));
    // The agent's own built-in commands as one-click shortcuts.
    let (cat, _) = r.catalog();
    let quick: Vec<String> = cat.commands.iter().filter(|c| c.source == "built-in").map(|c| c.name.clone()).take(10).collect();
    let mut chips = div().flex().flex_wrap().gap_2();
    for (i, name) in quick.into_iter().enumerate() {
        let n = name.clone();
        chips = chips.child(div().id(SharedString::from(format!("quick-{i}"))).h(px(26.)).px_2().flex().items_center().rounded(px(R)).border_1().border_color(rgb(border()))
            .font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(accent())).cursor_pointer().hover(|s| s.bg(rgb(raised()))).child(name)
            .on_click(cx.listener(move |t, _, _, cx| { t.prompt.update(cx, |p, cx| p.set_text(&format!("{n} "), cx)); t.controls_menu = None; cx.notify(); })));
    }
    let quick_block = div().flex().flex_col().gap_2().child(label("Quick commands")).child(chips);
    let body = div().id("controls-body").max_h(px(560.)).overflow_y_scroll().p_4().flex().flex_col().gap_5()
        .child(div().font_weight(FontWeight::SEMIBOLD).child(format!("{} controls", capital(agent))))
        .child(mode).child(limits).child(folders).child(notes).child(quick_block);
    popover("controls-backdrop", 400., div().child(body), |t, cx| { t.controls_menu = None; cx.notify(); }, cx)
}

fn model_label(r: &Root, agent: &str) -> String {
    let slug = models::chosen(agent);
    if slug.is_empty() { return "Default".into(); }
    r.model_opts.get(agent).and_then(|v| v.iter().find(|o| o.slug == slug)).map(|o| o.label.clone()).unwrap_or(slug)
}

fn model_button(r: &Root, agent: &'static str, cx: &mut Context<Root>) -> gpui::Stateful<gpui::Div> {
    let effort = models::effort(agent);
    let text = if effort.is_empty() { format!("Model: {}", model_label(r, agent)) } else { format!("Model: {}, {effort}", model_label(r, agent)) };
    quiet("model-btn", &text).on_click(cx.listener(move |t, _, _, cx| { t.model_menu = Some(agent.into()); cx.notify(); }))
}

/// Pick the model this machine uses for an agent. Takes effect on the next prompt.
fn model_menu(r: &Root, agent: &str, cx: &mut Context<Root>) -> gpui::Div {
    let current = models::chosen(agent);
    let mut rows: Vec<(String, String)> = vec![(String::new(), "Default".into())];
    rows.extend(r.model_opts.get(agent).into_iter().flatten().map(|o| (o.slug.clone(), o.label.clone())));
    let mut list = div().id("model-list").max_h(px(320.)).overflow_y_scroll().flex().flex_col().p_1()
        .child(div().px_2().py_1().text_size(px(12.)).text_color(rgb(muted())).child(format!("{} model on this computer", capital(agent))));
    for (i, (slug, text)) in rows.into_iter().enumerate() {
        let on = slug == current;
        let (a, s) = (agent.to_string(), slug.clone());
        list = list.child(div().id(SharedString::from(format!("model-{i}"))).px_2().py_1p5().rounded(px(6.)).cursor_pointer().flex().items_center().gap_2()
            .hover(|st| st.bg(rgb(raised()))).when(on, |d| d.bg(rgb(raised())))
            .child(div().flex_1().min_w_0().truncate().child(text))
            .when(!slug.is_empty(), |d| d.child(div().flex_none().font_family(CHAT_FONT).text_size(px(11.)).text_color(rgb(faint())).child(slug.clone())))
            .when(on, |d| d.child(icon("check", accent())))
            .on_click(cx.listener(move |_, _, _, cx| { models::set(&a, &s); cx.notify(); })));
    }
    if r.model_opts.get(agent).is_none_or(|v| v.is_empty()) {
        list = list.child(div().px_2().py_1().text_size(px(12.)).text_color(rgb(faint())).child("No other models found. The agent uses its own default."));
    }
    // Effort levels the picked model accepts; with the default model, every level any model accepts.
    let opts = r.model_opts.get(agent).cloned().unwrap_or_default();
    let mut levels: Vec<String> = match opts.iter().find(|o| o.slug == current) {
        Some(o) => o.efforts.clone(),
        None => { let mut v: Vec<String> = vec![]; for e in opts.iter().flat_map(|o| o.efforts.iter()) { if !v.contains(e) { v.push(e.clone()); } } v }
    };
    if levels.is_empty() { levels = ["low", "medium", "high", "xhigh", "max"].map(String::from).to_vec(); }
    let picked = models::effort(agent);
    let mut chips = div().flex().flex_wrap().gap_2();
    for (i, lv) in std::iter::once(String::new()).chain(levels).enumerate() {
        let on = lv == picked;
        let (a, l2) = (agent.to_string(), lv.clone());
        chips = chips.child(div().id(SharedString::from(format!("effort-{i}"))).h(px(28.)).px_3().flex().items_center().rounded(px(R)).cursor_pointer().text_size(px(13.))
            .border_1().border_color(rgb(if on { accent() } else { border() })).when(on, |d| d.bg(rgb(raised())).text_color(rgb(fg()))).when(!on, |d| d.text_color(rgb(muted())).hover(|s| s.bg(rgb(raised()))))
            .child(if lv.is_empty() { "Default".to_string() } else { lv })
            .on_click(cx.listener(move |_, _, _, cx| { models::set_effort(&a, &l2); cx.notify(); })));
    }
    let effort = div().flex().flex_col().gap_2().p_3().border_t_1().border_color(rgb(border()))
        .child(label("Effort")).child(chips)
        .child(div().text_size(px(11.)).text_color(rgb(faint())).child("Higher effort thinks longer and costs more of your plan. Applies from the next prompt."));
    popover("model-backdrop", 380., div().child(list).child(effort), |t, cx| { t.model_menu = None; cx.notify(); }, cx)
}

/// Heroicon for a button, by its id.
fn hero(id: &str) -> Option<&'static str> {
    Some(match id {
        "stats" => "squares-2x2", "signout" => "arrow-right-start-on-rectangle", "signin" => "arrow-right-end-on-rectangle",
        "redeem" => "arrow-right", "pick" | "folder" => "folder-open", "create" => "plus", "join" => "arrow-right-end-on-rectangle",
        "back" => "arrow-left", "usage-btn" => "chart-bar", "copy" => "link", "tools-btn" => "command-line", "send" => "paper-airplane",
        "theme-btn" => "swatch", "all-no" => "x-mark", "browser-btn" => "globe-alt", "browser-back" => "arrow-left", "browser-fwd" => "arrow-right", "browser-reload" => "arrow-path", "terminal-btn" => "code-bracket-square", "controls-btn" => "adjustments-horizontal", "stop-btn" => "stop", "attach-btn" => "paper-clip", "clear-data" => "trash", "model-btn" => "cpu-chip", "start" => "arrow-right", _ => return None,
    })
}
fn icon(name: &str, color: u32) -> gpui::Svg { gpui::svg().path(format!("icons/hero/{name}.svg")).size(px(16.)).flex_none().text_color(rgb(color)) }

fn primary(id: &'static str, text: &str) -> gpui::Stateful<gpui::Div> {
    div().id(id).h(px(34.)).px_4().flex().items_center().justify_center().rounded(px(R)).cursor_pointer()
        .bg(rgb(accent())).text_color(rgb(on_accent())).font_weight(FontWeight::SEMIBOLD)
        .hover(|s| s.opacity(0.9)).active(|s| s.opacity(0.8)).gap_2()
        .children(hero(id).map(|i| icon(i, on_accent()))).child(text.to_string())
}

/// Borderless button for toolbars: quiet until hovered.
fn ghost(id: impl Into<SharedString>, text: &str) -> gpui::Stateful<gpui::Div> {
    let id: SharedString = id.into();
    div().id(id.clone()).h(px(30.)).px_2().flex().flex_none().items_center().gap_2().rounded(px(R)).cursor_pointer().truncate()
        .text_color(rgb(muted())).text_size(px(13.)).hover(|s| s.bg(rgb(raised())).text_color(rgb(fg())))
        .children(hero(&id).map(|i| icon(i, muted()))).when(!text.is_empty(), |d| d.child(text.to_string()))
}

/// 0 is "until revoked".
const LINK_TIMES: [u32; 6] = [5, 15, 60, 360, 1440, 0];

fn span_label(mins: u32) -> String {
    match mins { 0 => "until you revoke it".into(), 60 => "1 hour".into(), m if m % 60 == 0 => format!("{} hours", m / 60), m => format!("{m} minutes") }
}

/// What the Share button opens: who may edit via an invite link, and the read-only web link.
fn share_menu(r: &Root, cx: &mut Context<Root>) -> gpui::Div {
    let Some(s) = &r.s else { return div() };
    let opts = [("editor", "Can edit".to_string()), ("viewer", "Watch only".to_string())];
    let mut times = div().flex().flex_wrap().gap_1();
    for m in LINK_TIMES {
        let on = r.link_mins == m;
        times = times.child(div().id(SharedString::from(format!("exp-{m}"))).h(px(26.)).px_2().flex().items_center().rounded(px(6.)).cursor_pointer().text_size(px(12.))
            .border_1().border_color(rgb(if on { accent() } else { border() })).when(on, |d| d.bg(rgb(raised())).text_color(rgb(fg()))).when(!on, |d| d.text_color(rgb(muted())).hover(|s| s.bg(rgb(raised()))))
            .child(match m { 5 => "5 min".to_string(), 15 => "15 min".to_string(), 60 => "1 hour".to_string(), 360 => "6 hours".to_string(), 1440 => "24 hours".to_string(), _ => "Until revoked".to_string() })
            .on_click(cx.listener(move |t, _, _, cx| { t.link_mins = m; if let Some(s) = &mut t.s { s.copied = false; s.share_copied = false; } cx.notify(); })));
    }
    let mut body = div().flex().flex_col().gap_2().p_3()
        .child(label("Links expire after"))
        .child(times)
        .child(div().text_size(px(11.)).text_color(rgb(faint())).child("Revoke a link any time. A session still ends 24 hours after it starts."))
        .child(div().h(px(1.)).my_1().bg(rgb(border())))
        .child(label("Invite a teammate"))
        .child(segment("inv", &opts, s.inv_role, cx, |t, k| { if let Some(s) = &mut t.s { s.inv_role = k; s.copied = false; } }))
        .child(quiet("copy", if s.copied { "Link copied" } else { "Copy invite link" }).on_click(cx.listener(|t, _, _, _| t.invite())))
        .child(div().h(px(1.)).my_1().bg(rgb(border())))
        .child(label("Read-only page"))
        .child(quiet("share-web", if s.share_copied { "Browser link copied" } else { "Copy read-only link" }).on_click(cx.listener(|t, _, _, cx| t.share(cx))));
    if s.share_copied {
        body = body.child(quiet("revoke-web", "Revoke link").on_click(cx.listener(|t, _, _, cx| {
            let Some(s) = &mut t.s else { return };
            s.share_copied = false;
            let api = s.api.clone();
            t.rt.spawn(async move { let _ = api.revoke_share().await; });
            cx.notify();
        })));
    }
    popover("share-backdrop", 280., body, |t, cx| { t.share_menu = false; cx.notify(); }, cx)
}

fn quiet(id: impl Into<SharedString>, text: &str) -> gpui::Stateful<gpui::Div> {
    let id: SharedString = id.into();
    div().id(id.clone()).h(px(30.)).px_3().flex().flex_none().items_center().rounded(px(R)).cursor_pointer()
        .border_1().border_color(rgb(border())).text_color(rgb(fg())).text_size(px(13.))
        .hover(|s| s.bg(rgb(raised()))).gap_2()
        .children(hero(&id).map(|i| icon(i, fg()))).child(text.to_string())
}

/// Segmented control: one frame, the active segment lifts.
fn segment(
    id: &'static str, opts: &[(&'static str, String)], active: &str,
    cx: &mut Context<Root>, set: fn(&mut Root, &'static str),
) -> gpui::Div {
    let mut row = div().flex().flex_wrap().max_w_full().p(px(3.)).rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border()));
    for (key, text) in opts {
        let key = *key;
        let on = active == key;
        row = row.child(
            div().id(SharedString::from(format!("{id}-{key}"))).h(px(28.)).px_3().flex().items_center().gap_2()
                .rounded(px(R - 3.)).cursor_pointer().text_size(px(13.))
                .when(on, |d| d.bg(rgb(raised())).text_color(rgb(fg())).font_weight(FontWeight::MEDIUM))
                .when(!on, |d| d.text_color(rgb(muted())).hover(|s| s.text_color(rgb(fg()))))
                .when(AGENTS.contains(&key), |d| d.child(logo(key, 14.)))
                .child(text.clone())
                .on_click(cx.listener(move |t, _, _, cx| { set(t, key); cx.notify(); })),
        );
    }
    row
}

fn framed(input: &Entity<TextInput>, window: &Window, cx: &App) -> gpui::Div {
    let focused = input.read(cx).focus_handle(cx).is_focused(window);
    div().w_full().h(px(36.)).px_3().flex().items_center().rounded(px(R)).bg(rgb(surface())).border_1()
        .border_color(rgb(if focused { accent() } else { border() })).child(div().w_full().child(input.clone()))
}

fn labelled(t: &str, input: &Entity<TextInput>, window: &Window, cx: &App) -> gpui::Div {
    div().flex().flex_col().gap_1().child(label(t)).child(framed(input, window, cx))
}

fn status_look(st: Option<&Status>) -> (u32, &'static str) {
    match st {
        Some(Status::Ready) => (ok(), "ready"),
        Some(Status::NotLoggedIn) => (warn(), "not logged in"),
        Some(Status::NotInstalled) => (danger(), "not installed"),
        None => (faint(), "checking"),
    }
}

fn status_row(name: &str, st: Option<&Status>) -> gpui::Div {
    let (color, text) = match st {
        Some(Status::Ready) => (ok(), "ready"),
        Some(Status::NotLoggedIn) => (warn(), "not logged in"),
        Some(Status::NotInstalled) => (danger(), "not installed"),
        None => (faint(), "checking"),
    };
    div().flex().items_center().gap_2().child(logo(name, 14.)).child(div().text_color(rgb(fg())).child(capital(name)))
        .child(dot(color))
        .child(div().text_color(rgb(muted())).text_size(px(12.)).child(text))
}

/// Text with @tags picked out; tags that name me get a stronger weight.
fn rich(text: &str, known: &[String], me: &str) -> gpui::Div {
    let hl = mentions(text, known).into_iter().map(|(r, who)| {
        let mine = who.eq_ignore_ascii_case(me);
        (r, HighlightStyle { color: Some(rgb(accent()).into()), font_weight: Some(if mine { FontWeight::BOLD } else { FontWeight::MEDIUM }), ..Default::default() })
    }).collect::<Vec<_>>();
    div().min_w_0().text_color(rgb(fg())).child(StyledText::new(text.to_string()).with_highlights(hl))
}

/// Agent prose is Markdown.
fn prose(text: &str, known: &[String], me: &str, cx: &mut Context<Root>) -> gpui::Div { md::view(text, known, me, cx) }

fn diff_block(detail: &str) -> gpui::Div {
    let mut b = div().flex().flex_col().px_3().py_2().ml(px(40.)).rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border()))
        .font_family(CHAT_FONT).text_size(px(12.));
    for l in detail.lines() {
        let (color, tint) = if l.starts_with("+ ") { (ok(), Some(add_bg())) } else if l.starts_with("- ") { (danger(), Some(del_bg())) } else { (muted(), None) };
        let row = div().w_full().text_color(rgb(color)).child(l.to_string());
        b = b.child(match tint { Some(t) => row.bg(rgb(t)), None => row });
    }
    b
}

fn tool_row(t: &Tool, open: bool, cx: &mut Context<Root>) -> gpui::Div {
    let id = t.id.clone();
    let has_detail = !t.detail.is_empty();
    let state: gpui::AnyElement = match t.status.as_str() {
        "running" => dot(accent()).with_animation("run", Animation::new(std::time::Duration::from_millis(1100)).repeat().with_easing(pulsating_between(0.25, 1.0)), |d, v| d.opacity(v)).into_any_element(),
        "error" => div().text_color(rgb(danger())).text_size(px(12.)).child("✕").into_any_element(),
        _ => div().text_color(rgb(ok())).text_size(px(12.)).child("✓").into_any_element(),
    };
    let head = div().id(SharedString::from(format!("tool-{id}"))).flex().items_center().gap_2().py_1().pl(px(40.)).rounded(px(R))
        .when(has_detail, |d| d.cursor_pointer().hover(|s| s.bg(rgb(surface()))))
        .child(div().w(px(14.)).flex().justify_center().child(state))
        .child(div().px_2().py_0p5().rounded(px(6.)).bg(rgb(raised())).text_size(px(11.)).font_weight(FontWeight::MEDIUM).text_color(rgb(muted())).child(t.name.clone()))
        .child(div().flex_1().min_w_0().truncate().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(fg())).child(t.summary.clone()))
        .when(has_detail, |d| d.child(div().pr_2().text_size(px(11.)).text_color(rgb(faint())).child(if open { "hide" } else { "show" })))
        .on_click(cx.listener(move |t, _, _, cx| {
            if let Some(s) = &mut t.s { if !s.open.remove(&id) { s.open.insert(id.clone()); } }
            cx.notify();
        }));
    let mut row = div().flex().flex_col().child(head);
    if open && has_detail { row = row.child(diff_block(&t.detail)); }
    row
}

fn files_row(card_id: &str, files: &[FileChange], s: &Sess, cx: &mut Context<Root>) -> gpui::Div {
    let mut card = div().ml(px(40.)).my_1().flex().flex_col().rounded(px(R)).border_1().border_color(rgb(border())).bg(rgb(surface())).flex_none()
        .child(div().px_3().py_2().border_b_1().border_color(rgb(border())).text_size(px(12.)).font_weight(FontWeight::MEDIUM).text_color(rgb(muted()))
            .child(format!("{} file{} changed", files.len(), if files.len() == 1 { "" } else { "s" })));
    for (i, f) in files.iter().take(12).enumerate() {
        let (badge, color) = match f.kind.as_str() { "created" => ("A", ok()), "deleted" => ("D", danger()), _ => ("M", warn()) };
        let adds = f.diff.lines().filter(|l| l.starts_with("+ ")).count();
        let dels = f.diff.lines().filter(|l| l.starts_with("- ")).count();
        let runs_here = !s.archived && (s.j.mode == "local" || s.room.runner == s.j.mid);
        let verdict = s.verdict.get(&f.path).copied();
        let reviewable = runs_here && verdict.is_none() && undo::can(&s.j.id, &f.path);
        let small = |id: String, text: &'static str, color: u32| div().id(SharedString::from(id)).flex_none().h(px(20.)).px_2().flex().items_center().rounded(px(4.))
            .border_1().border_color(rgb(border())).text_size(px(11.)).text_color(rgb(color)).cursor_pointer().hover(|st| st.bg(rgb(raised()))).child(text);
        let (keep_path, drop_path) = (f.path.clone(), f.path.clone());
        let mut entry = div().flex().flex_none().flex_col().when(i > 0, |d| d.border_t_1().border_color(rgb(border())))
            .child(div().px_3().py_1p5().flex().gap_3().items_center()
                .child(div().w(px(12.)).font_family(CHAT_FONT).text_size(px(12.)).font_weight(FontWeight::BOLD).text_color(rgb(color)).child(badge))
                .child(div().flex_1().min_w_0().truncate().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(fg())).child(f.path.clone()))
                .when(adds + dels > 0, |d| d.child(div().flex_none().font_family(CHAT_FONT).text_size(px(11.)).flex().gap_2()
                    .when(adds > 0, |d| d.child(div().text_color(rgb(ok())).child(format!("+{adds}"))))
                    .when(dels > 0, |d| d.child(div().text_color(rgb(danger())).child(format!("-{dels}"))))))
                .when_some(verdict, |d, kept| d.child(div().flex_none().text_size(px(11.)).text_color(rgb(if kept { ok() } else { muted() })).child(if kept { "kept" } else { "rejected" })))
                .when(reviewable, |d| d.child(div().flex_none().flex().gap_1()
                    .child(small(format!("keep-{card_id}-{i}"), "Keep", ok()).on_click(cx.listener(move |t, _, _, cx| t.keep_file(keep_path.clone(), cx))))
                    .child(small(format!("reject-{card_id}-{i}"), "Reject", danger()).on_click(cx.listener(move |t, _, _, cx| t.reject_file(drop_path.clone(), cx)))))));
        if !f.diff.is_empty() {
            let mut lines = div().flex().flex_none().flex_col().pb_1().font_family(CHAT_FONT).text_size(px(12.));
            for (index, l) in f.diff.lines().enumerate() {
                let (c, tint) = if l.starts_with("+ ") { (ok(), Some(add_bg())) } else if l.starts_with("- ") { (danger(), Some(del_bg())) } else { (muted(), None) };
                let cursor = api::Cursor { card: card_id.to_string(), file: f.path.clone(), row: index };
                let watchers: Vec<_> = s.room.members.iter().filter(|p| p.mid != s.j.mid && p.cursor.as_ref() == Some(&cursor)).map(|p| base(&p.name)).collect();
                let local = s.local.clone();
                let row = div().w_full().px_3().min_w_0().text_color(rgb(c))
                    .child(l.to_string())
                    .when(!watchers.is_empty(), |d| d.child(div().text_color(rgb(accent())).child(format!("▸ {}", watchers.join(", ")))))
                    .when(!s.archived && !card_id.is_empty(), |d| d.on_mouse_move(cx.listener(move |_, _: &gpui::MouseMoveEvent, _, _| {
                        local.lock().unwrap().cursor = Some((cursor.clone(), Instant::now()));
                    })));
                lines = lines.child(match tint { Some(t) => row.bg(rgb(t)), None => row });
            }
            entry = entry.child(lines);
        }
        card = card.child(entry);
    }
    if files.len() > 12 { card = card.child(div().px_3().py_1().text_size(px(12.)).text_color(rgb(faint())).child(format!("and {} more", files.len() - 12))); }
    card
}


fn level_name(key: &str) -> &'static str { match key { "web" => "Files + web", "everything" => "Everything", _ => "Files only" } }

/// None = the tool is available at this access level; Some(level) = the level needed to unlock it.
fn needs(agent: &str, access: &str, tool: &str) -> Option<&'static str> {
    let web = |a: &str| if a == "files" { Some("Files + web") } else { None };
    let all = |a: &str| if a == "everything" { None } else { Some("Everything") };
    if agent == "claude" {
        match tool { "Read" | "Edit" | "Write" | "Glob" | "Grep" => None, "WebSearch" | "WebFetch" => web(access), _ => all(access) }
    } else {
        match tool { "Shell" | "Apply patch" => None, "Web search" => web(access), _ => all(access) }
    }
}

/// What the agent may do on this machine. Raising it past files+web asks for a second, explicit confirmation.
fn access_control(r: &Root, cx: &mut Context<Root>) -> gpui::Div {
    let opts = [("files", "Files only".to_string()), ("web", "Files + web".to_string()), ("everything", "Everything".to_string())];
    let cur = r.access.lock().unwrap().key();
    let note = match cur {
        "web" => "Reads and edits files in the folder and can use the web.",
        "everything" => "Can run any command and use any tool on this computer, with no sandbox.",
        _ => "Reads and edits files in the folder. No shell on Claude, a sandboxed shell on Codex, edits only on Antigravity.",
    };
    let mut c = div().flex().flex_col().gap_2()
        .child(segment("access", &opts, cur, cx, |t, k| match k {
            "everything" => t.pending_all = true,
            other => { *t.access.lock().unwrap() = Access::parse(other); t.pending_all = false; t.republish(); }
        }))
        .child(div().text_size(px(12.)).text_color(rgb(if cur == "everything" { danger() } else { muted() })).max_w(px(440.)).child(note));
    if r.pending_all {
        c = c.child(div().p_3().flex().flex_col().gap_2().rounded(px(R)).border_1().border_color(rgb(danger())).bg(rgb(surface()))
            .child(div().font_weight(FontWeight::SEMIBOLD).text_color(rgb(danger())).child("Allow everything?"))
            .child(div().text_size(px(12.)).text_color(rgb(fg())).child("The agent will be able to run any command, change any file you can, and use every tool and connected service. In a host session, anyone who can prompt can do this on your computer. Only turn it on if you trust everyone with an edit link."))
            .child(div().flex().gap_2()
                .child(div().id("all-yes").h(px(30.)).px_3().flex().items_center().rounded(px(R)).cursor_pointer().bg(rgb(danger())).text_color(rgb(bg())).font_weight(FontWeight::SEMIBOLD).text_size(px(13.)).child("Allow everything")
                    .on_click(cx.listener(|t, _, _, cx| { *t.access.lock().unwrap() = Access::Everything; t.pending_all = false; t.republish(); cx.notify(); })))
                .child(quiet("all-no", "Cancel").on_click(cx.listener(|t, _, _, cx| { t.pending_all = false; cx.notify(); })))));
    }
    c
}

fn spark(days: &[u64]) -> gpui::Div {
    let max = days.iter().copied().max().unwrap_or(0).max(1) as f32;
    let mut row = div().flex().items_end().gap_1().h(px(30.));
    for d in days { row = row.child(div().w(px(10.)).h(px((3.0 + 27.0 * (*d as f32 / max)).max(3.0))).rounded(px(2.)).bg(rgb(if *d > 0 { accent() } else { raised() }))); }
    row
}

/// Real usage per agent, read from the agents' own logs on this machine (see providers.rs): totals first, then one row per agent.
fn usage_dashboard(narrow: bool, report: Option<&providers::Report>, scanning: bool) -> gpui::Div {
    let store = usage::snapshot(); // plan figures Claude reported to manybots; its own logs do not carry them
    let now = history::now();
    let (mut reqs, mut week, mut month) = (0u64, 0u64, 0u64);
    let mut rows = div().flex().flex_col().gap_3();
    for a in AGENTS {
        let (days, m, w, files, limits, limits_at) = match report {
            Some(r) => {
                let p = r.agent(a);
                let (limits, at) = if p.limits.is_empty() { (store.agent(a).limits.clone(), store.agent(a).limits_at) } else { (p.limits.clone(), p.limits_at) };
                (p.last_days(7, now), p.span(30, now), p.span(7, now), p.files, limits, at)
            }
            None => { let u = store.agent(a); (usage::last_days(u, 7, now), Default::default(), Default::default(), 0, u.limits.clone(), u.limits_at) }
        };
        reqs += m.req; week += w.tokens(); month += m.tokens();
        let mut c = div().p_5().flex().flex_col().gap_4().rounded(px(R + 4.)).bg(rgb(surface())).border_1().border_color(rgb(border()))
            .child(div().flex().justify_between().items_center()
                .child(div().flex().items_center().gap_2().child(logo(a, 18.)).child(div().text_size(px(15.)).font_weight(FontWeight::SEMIBOLD).child(capital(a))))
                .child(div().text_size(px(12.)).text_color(rgb(muted())).child(format!("{} requests in 30 days", m.req))));
        if report.is_none() {
            c = c.child(div().text_size(px(12.)).text_color(rgb(muted())).child("Reading the agent's logs on this machine..."));
        } else if m.req == 0 && limits.is_empty() {
            c = c.child(div().text_size(px(12.)).text_color(rgb(muted())).child(if files == 0 { "No usage found on this machine." } else { "Nothing in the last 30 days." }));
        } else {
            let mut plan = div().flex_1().min_w_0().flex().flex_col().gap_3();
            for l in &limits {
                let reset = l.resets * 1000 <= now;
                let note = if reset { "window has reset".to_string() } else { format!("resets in {}", fmt_span(l.resets - now / 1000)) };
                plan = plan.child(bar_row(&format!("{} window", l.name), if reset { 0.0 } else { l.pct }, note));
            }
            if limits.is_empty() { plan = plan.child(div().text_size(px(12.)).text_color(rgb(faint())).child("This agent does not report plan limits.")); }
            else { plan = plan.child(div().text_size(px(11.)).text_color(rgb(faint())).child(format!("Plan figures from {}.", history::ago(limits_at)))); }
            let recent = div().flex().flex_col().gap_2().flex_none().when(!narrow, |d| d.w(px(190.)).pl_5().border_l_1().border_color(rgb(border())))
                .child(stat("Last 7 days", format!("{} tokens", fmt_tokens(w.tokens()))))
                .child(spark(&days));
            c = c.child(div().flex().gap_5().when(narrow, |d| d.flex_col()).child(plan).child(recent))
                .child(div().pt_3().border_t_1().border_color(rgb(border())).text_size(px(12.)).text_color(rgb(muted())).child(format!(
                    "Last 30 days: {} in, {} cached, {} out", fmt_tokens(m.input), fmt_tokens(m.cached), fmt_tokens(m.output))));
        }
        rows = rows.child(c);
    }
    let tile = |name: &str, value: String| div().flex_1().min_w_0().p_4().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border()))
        .child(stat(name, value));
    div().flex().flex_col().gap_5()
        .child(div().flex().flex_col().gap_1()
            .child(div().font_family(DISPLAY_FONT).text_size(px(30.)).font_weight(FontWeight::BOLD).child("Usage"))
            .child(div().text_color(rgb(muted())).child(if scanning && report.is_some() { "Read from each agent's own logs on this machine. Refreshing..." } else { "Read from each agent's own logs on this machine, including runs outside manybots." })))
        .child(div().flex().gap_3().when(narrow, |d| d.flex_col())
            .child(tile("Requests, 30 days", reqs.to_string()))
            .child(tile("Tokens, last 7 days", fmt_tokens(week)))
            .child(tile("Tokens, last 30 days", fmt_tokens(month))))
        .child(rows)
}

impl Root {
    fn tools_panel(&self, window: &Window, cx: &mut Context<Self>) -> gpui::Div {
        let (cat, access) = self.catalog();
        let s = self.s.as_ref().unwrap();
        let runs_here = s.j.mode == "local" || s.j.role == "owner";
        let q = self.search.read(cx).text().to_lowercase();
        let hit = |n: &str, d: &str| q.is_empty() || n.to_lowercase().contains(&q) || d.to_lowercase().contains(&q);
        let allowed = cat.tools.iter().filter(|t| needs(&s.j.agent, &access, &t.name).is_none()).count();
        let tabs = [
            ("commands", format!("Commands {}", cat.commands.len())),
            ("tools", format!("Tools {}", cat.tools.len())),
            ("plugins", format!("Plugins {}", cat.plugins.len() + cat.mcp.len())),
            ("prompts", format!("Prompts {}", self.saved.len())),
        ];
        let mut list = div().id("tools-list").max_h(px(260.)).overflow_y_scroll().flex().flex_col();
        match self.tools_tab {
            "commands" => {
                let rows: Vec<&Cmd> = cat.commands.iter().filter(|c| hit(&c.name, &c.desc)).collect();
                if rows.is_empty() { list = list.child(div().p_3().text_color(rgb(muted())).child(if cat.commands.is_empty() { "Nothing found yet. The agent may still be starting up." } else { "No match." })); }
                for (i, c) in rows.iter().take(150).enumerate() {
                    let name = c.name.clone();
                    list = list.child(div().id(SharedString::from(format!("cmd-{i}"))).px_3().py_1().cursor_pointer().hover(|st| st.bg(rgb(raised()))).flex().flex_col()
                        .child(div().flex().justify_between().gap_3()
                            .child(div().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(accent())).child(c.name.clone()))
                            .child(div().flex_none().text_size(px(11.)).text_color(rgb(faint())).child(c.source.clone())))
                        .when(!c.desc.is_empty(), |d| d.child(div().text_size(px(12.)).text_color(rgb(muted())).child(c.desc.clone())))
                        .on_click(cx.listener(move |t, _, _, cx| { t.prompt.update(cx, |p, cx| p.set_text(&format!("{name} "), cx)); t.tools_open = false; cx.notify(); })));
                }
                if rows.len() > 150 { list = list.child(div().p_3().text_size(px(12.)).text_color(rgb(faint())).child(format!("{} more. Narrow the search.", rows.len() - 150))); }
            }
            "tools" => {
                let mut group = String::new();
                for t in cat.tools.iter().filter(|t| hit(&t.name, &t.group)) {
                    if t.group != group {
                        group = t.group.clone();
                        list = list.child(div().px_3().pt_2().pb_1().text_size(px(11.)).font_weight(FontWeight::MEDIUM).text_color(rgb(muted())).child(group.clone()));
                    }
                    let lock = needs(&s.j.agent, &access, &t.name);
                    list = list.child(div().px_3().py(px(3.)).flex().justify_between().gap_3()
                        .child(div().min_w_0().truncate().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(if lock.is_some() { faint() } else { fg() })).child(t.name.clone()))
                        .child(div().flex_none().text_size(px(11.)).text_color(rgb(if lock.is_some() { faint() } else { ok() })).child(match lock { Some(l) => format!("needs {l}"), None => "allowed".into() })));
                }
                if cat.tools.is_empty() { list = list.child(div().p_3().text_color(rgb(muted())).child("Nothing found yet.")); }
            }
            "prompts" => {
                list = list.child(div().px_3().py_2().flex().items_center().justify_between().gap_3()
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child("Type a prompt, then save it. {{clipboard}} and {{folder}} fill in when used."))
                    .child(quiet("save-prompt", "Save current").on_click(cx.listener(|t, _, _, cx| t.save_current_prompt(cx)))));
                for (i, p) in self.saved.iter().enumerate().filter(|(_, p)| hit(&p.name, &p.text)) {
                    list = list.child(div().id(SharedString::from(format!("sp-{i}"))).px_3().py_1().cursor_pointer().hover(|st| st.bg(rgb(raised()))).flex().items_center().gap_3()
                        .child(div().flex_1().min_w_0().flex().flex_col()
                            .child(div().truncate().text_size(px(13.)).font_weight(FontWeight::MEDIUM).child(p.name.clone()))
                            .child(div().truncate().text_size(px(12.)).text_color(rgb(muted())).child(p.text.clone())))
                        .child(div().id(SharedString::from(format!("sp-x-{i}"))).size(px(20.)).flex().items_center().justify_center().rounded(px(4.)).hover(|st| st.bg(rgb(border())))
                            .child(icon("trash", muted())).on_click(cx.listener(move |t, _, _, cx| { t.delete_saved(i, cx); cx.stop_propagation(); })))
                        .on_click(cx.listener(move |t, _, _, cx| t.use_saved(i, cx))));
                }
            }
            _ => {
                for p in cat.plugins.iter().filter(|p| hit(&p.name, "")) {
                    list = list.child(div().px_3().py_1().flex().justify_between().child(div().child(p.name.clone())).child(div().text_size(px(11.)).text_color(rgb(faint())).child(p.version.clone())));
                }
                if !cat.mcp.is_empty() { list = list.child(div().px_3().pt_2().pb_1().text_size(px(11.)).font_weight(FontWeight::MEDIUM).text_color(rgb(muted())).child("Connected services (MCP)")); }
                for m in cat.mcp.iter().filter(|m| hit(&m.name, &m.status)) {
                    let good = m.status == "connected" || m.status == "enabled";
                    list = list.child(div().px_3().py(px(3.)).flex().justify_between().gap_3()
                        .child(div().min_w_0().truncate().text_size(px(12.)).child(m.name.clone()))
                        .child(div().flex_none().text_size(px(11.)).text_color(rgb(if good { ok() } else { faint() })).child(m.status.clone())));
                }
                if cat.plugins.is_empty() && cat.mcp.is_empty() { list = list.child(div().p_3().text_color(rgb(muted())).child("No plugins or connected services.")); }
            }
        }
        let head = div().p_3().flex().flex_col().gap_3()
            .child(div().flex().justify_between().items_baseline()
                .child(div().font_weight(FontWeight::SEMIBOLD).child(format!("{} commands and tools", capital(&s.j.agent))))
                .child(div().text_size(px(11.)).text_color(rgb(muted())).child(format!("{allowed} of {} tools allowed", cat.tools.len()))))
            .child(if runs_here { access_control(self, cx) } else {
                div().text_size(px(12.)).text_color(rgb(muted())).child(format!("On the host's machine: {}. Only the host can change this.", level_name(&access)))
            })
            .child(segment("tools-tab", &tabs, self.tools_tab, cx, |t, k| t.tools_tab = k))
            .child(framed(&self.search, window, cx));
        popover("tools-backdrop", 480., div().child(head).child(div().border_t_1().border_color(rgb(border())).child(list)), |t, cx| t.toggle_tools(cx), cx)
    }
}

// ---------- screens ----------

fn theme_button(cx: &mut Context<Root>) -> gpui::Stateful<gpui::Div> {
    let look = match theme::mode() { theme::Mode::System => "auto", theme::Mode::Dark => "dark", theme::Mode::Light => "light" };
    quiet("theme-btn", &format!("Theme: {} ({look})", theme::family_name())).on_click(cx.listener(|t, _, _, cx| t.toggle_theme_menu(cx)))
}

/// A modal centred over the app on a dimmed backdrop; clicking the backdrop closes it.
fn popover(id: &'static str, width: f32, body: gpui::Div, on_close: impl Fn(&mut Root, &mut Context<Root>) + 'static, cx: &mut Context<Root>) -> gpui::Div {
    div().absolute().inset_0().flex().items_center().justify_center()
        .child(div().id(id).absolute().inset_0().bg(gpui::black().opacity(0.4)).on_click(cx.listener(move |t, _, _, cx| on_close(t, cx))))
        .child(div().w(px(width)).max_w(gpui::relative(0.92)).max_h(gpui::relative(0.86)).overflow_hidden().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border()))
            .shadow_lg().occlude().child(body))
}

/// VS Code style picker: pick a family, choose dark / light / follow the OS. Hovering previews, clicking away undoes it.
fn theme_menu(cx: &mut Context<Root>) -> gpui::Div {
    let looks = [("system", "Auto".to_string()), ("dark", "Dark".to_string()), ("light", "Light".to_string())];
    let mut list = div().id("theme-list").max_h(px(380.)).overflow_y_scroll().flex().flex_col().p_1();
    let dark = theme::is_dark();
    for (i, f) in theme::FAMILIES.iter().enumerate() {
        let active = i == theme::family();
        let t = theme::of(i, dark);
        let swatch = |c: u32| div().size(px(12.)).rounded_full().border_1().border_color(rgb(theme::border())).bg(rgb(c));
        list = list.child(div().id(SharedString::from(format!("theme-{i}"))).px_2().py(px(6.)).rounded(px(6.)).cursor_pointer()
            .flex().items_center().gap_3()
            .when(active, |d| d.bg(rgb(raised())))
            .hover(|s| s.bg(rgb(raised())))
            .child(div().flex().gap_1().child(swatch(t.bg)).child(swatch(t.surface)).child(swatch(t.accent)))
            .child(div().flex_1().text_size(px(13.)).child(f.name))
            .when(active, |d| d.child(div().text_size(px(11.)).text_color(rgb(accent())).child("selected")))
            .on_hover(cx.listener(move |_, hovered: &bool, _, cx| { if *hovered { theme::set_family(i); cx.notify(); } }))
            .on_click(cx.listener(move |t, _, _, cx| t.pick_theme(i, cx))));
    }
    let head = div().px_3().pt_3().pb_2().flex().flex_col().gap_2()
        .child(div().text_size(px(11.)).text_color(rgb(muted())).child("Appearance"))
        .child(segment("look", &looks, theme::mode().key(), cx, |t, k| {
            theme::set_mode(theme::Mode::parse(k).unwrap_or(theme::Mode::System));
            theme::save();
            t.theme_saved.1 = theme::mode();
        }))
        .child(div().pt_1().text_size(px(11.)).text_color(rgb(muted())).child("Color theme"));
    popover("theme-backdrop", 300., div().child(head).child(list), |t, cx| t.close_theme_menu(true, cx), cx)
}

fn bar_row(name: &str, pct: f64, note: String) -> gpui::Div {
    let frac = (pct / 100.0).clamp(0.0, 1.0) as f32;
    let color = if pct >= 90.0 { danger() } else if pct >= 75.0 { warn() } else { accent() };
    div().flex().flex_col().gap_1()
        .child(div().flex().justify_between().text_size(px(12.))
            .child(div().text_color(rgb(fg())).child(name.to_string()))
            .child(div().text_color(rgb(muted())).child(format!("{:.0}% used", pct))))
        .child(div().h(px(6.)).w_full().rounded_full().bg(rgb(raised())).child(div().h_full().w(gpui::relative(frac.max(0.02))).rounded_full().bg(rgb(color))))
        .child(div().text_size(px(11.)).text_color(rgb(faint())).child(note))
}

fn stat(label: &str, value: String) -> gpui::Div {
    div().flex().flex_col().gap_0p5().child(div().text_size(px(11.)).text_color(rgb(muted())).child(label.to_string()))
        .child(div().text_size(px(15.)).font_weight(FontWeight::SEMIBOLD).child(value))
}

fn usage_panel(r: &Root, s: &Sess, window: &Window, cx: &mut Context<Root>) -> gpui::Div {
    let st = &s.stats;
    let now = history::now() / 1000;
    let mut body = div().p_4().flex().flex_col().gap_4()
        .child(div().flex().justify_between().items_center()
            .child(div().font_weight(FontWeight::SEMIBOLD).child(format!("{} usage", capital(&s.j.agent))))
            .child(div().text_size(px(12.)).text_color(rgb(muted())).child(st.model.clone().unwrap_or_default())));
    if !st.limits.is_empty() {
        let whose = if s.j.mode == "host" { "the host's plan" } else { "the plan of whoever ran last" };
        let mut sec = div().flex().flex_col().gap_3().child(label("Plan limits"));
        for l in &st.limits {
            let note = if l.resets > now { format!("resets in {}", fmt_span(l.resets - now)) } else { "window has reset".to_string() };
            sec = sec.child(bar_row(&format!("{} window", l.name), l.pct, note));
        }
        body = body.child(sec.child(div().text_size(px(11.)).text_color(rgb(faint())).child(format!("As of the last run, on {whose}."))));
    }
    if let Some(c) = st.ctx {
        let sec = div().flex().flex_col().gap_3().child(label("Context"));
        body = body.child(match st.ctx_max.filter(|m| *m > 0) {
            Some(m) => sec.child(bar_row("Context window", c as f64 / m as f64 * 100.0, format!("{} of {} tokens in this conversation", fmt_tokens(c), fmt_tokens(m)))),
            None => sec.child(div().text_color(rgb(muted())).child(format!("About {} tokens in this conversation. This agent does not report its window size.", fmt_tokens(c)))),
        });
    }
    if st.runs == 0 {
        body = body.child(div().text_color(rgb(muted())).child("No runs yet. Usage appears here after the agent answers."));
    } else {
        body = body.child(div().flex().flex_col().gap_3().child(label("This session"))
            .child(div().flex().gap_6().child(stat("Runs", st.runs.to_string())).child(stat("Time working", fmt_span(st.ms / 1000))))
            .child(div().flex().gap_6().child(stat("Input", fmt_tokens(st.input))).child(stat("Cached", fmt_tokens(st.cached))).child(stat("Output", fmt_tokens(st.output))))
            .when(st.has_cost, |d| d.child(stat("Cost at list price", format!("${:.2}", st.cost)))));
        let mut people = div().flex().flex_col().gap_1().child(label("By person"));
        for (name, p) in &st.by_person {
            people = people.child(div().flex().justify_between().text_size(px(13.))
                .child(div().child(name.clone()))
                .child(div().text_color(rgb(muted())).child(format!("{} runs, {} tokens{}", p.runs, fmt_tokens(p.tokens), if st.has_cost { format!(", ${:.2}", p.cost) } else { String::new() }))));
        }
        body = body.child(people);
    }
    if s.j.agent != "claude" {
        body = body.child(div().text_size(px(11.)).text_color(rgb(faint())).child(format!("{} reports tokens only. It does not expose plan limits or cost.", capital(&s.j.agent))));
    } else if st.has_cost {
        body = body.child(div().text_size(px(11.)).text_color(rgb(faint())).child("Cost is the list-price equivalent. On a subscription you are not billed per token."));
    }
    let b = &r.budget;
    let kinds = [("cost", "Spend ($)".to_string()), ("pct", "Plan (%)".to_string())];
    let acts = [("warn", "Warn".to_string()), ("stop", "Stop".to_string())];
    let mut budget = div().flex().flex_col().gap_2().child(label("Budget"))
        .child(div().flex().flex_wrap().gap_2()
            .child(segment("budget-kind", &kinds, if b.percent { "pct" } else { "cost" }, cx, |t, k| { t.budget.percent = k == "pct"; t.budget.save(); if let Some(s) = &mut t.s { s.warned = false; } }))
            .child(segment("budget-act", &acts, if b.stop { "stop" } else { "warn" }, cx, |t, k| { t.budget.stop = k == "stop"; t.budget.save(); })))
        .child(div().flex().items_center().gap_2()
            .child(div().w(px(96.)).child(framed(&r.budget_in, window, cx)))
            .child(div().text_size(px(12.)).text_color(rgb(muted())).child(if b.percent { "% of the plan window" } else { "dollars in this session" })));
    if let (true, Some(used)) = (b.limit > 0.0, b.used(cost_of(&s.stats), pct_of(&s.stats))) {
        budget = budget.child(bar_row("Used", used / b.limit * 100.0, format!("{} of {}", b.unit(used), b.unit(b.limit))));
    } else if b.limit > 0.0 {
        budget = budget.child(div().text_size(px(11.)).text_color(rgb(faint())).child(format!("{} does not report this, so the limit cannot trigger.", capital(&s.j.agent))));
    }
    budget = budget.child(div().text_size(px(11.)).text_color(rgb(faint())).child(if b.stop { "At the limit the queue is cleared and new prompts are blocked until you raise it." } else { "At the limit you get a warning. Set Stop to block prompts. 0 turns the limit off." }));
    let body = body.child(budget);
    popover("usage-backdrop", 360., body, |t, cx| t.toggle_usage(cx), cx)
}


impl Root {
    fn account_block(&self, cx: &mut Context<Self>) -> gpui::Div {
        let Some(a) = &self.account else { return div() };
        let url = format!("{}/dashboard", a.server.trim_end_matches('/'));
        let face = match &self.avatar {
            Some(img) => gpui::img(img.clone()).size(px(36.)).flex_none().rounded_full().object_fit(gpui::ObjectFit::Cover).into_any_element(),
            None => div().size(px(36.)).flex_none().rounded_full().bg(rgb(accent())).text_color(rgb(on_accent())).flex().items_center().justify_center()
                .font_weight(FontWeight::SEMIBOLD).child(a.name.chars().next().map(|c| c.to_uppercase().to_string()).unwrap_or_default()).into_any_element(),
        };
        div().flex().flex_col().gap_3()
            .child(div().flex().items_center().gap_3().child(face)
                .child(div().flex().flex_col().min_w_0()
                    .child(div().font_weight(FontWeight::MEDIUM).truncate().child(a.name.clone()))
                    .children(a.email.clone().map(|e| div().text_size(px(12.)).text_color(rgb(muted())).truncate().child(e)))))
            .child(div().flex().flex_wrap().gap_2()
                .child(primary("stats", "Dashboard").on_click(cx.listener(move |_, _, _, cx| cx.open_url(&url))))
                .child(quiet("signout", "Sign out").on_click(cx.listener(|t, _, _, cx| t.sign_out(cx)))))
    }

    /// First thing a signed-out person sees: the product in one picture, then one button.
    fn welcome(&mut self, window: &Window, cx: &mut Context<Self>) -> gpui::Div {
        let size = window.viewport_size();
        let wide = size.width >= px(900.);
        let head = if wide { 56. } else { 40. };
        let perks = [("link", "Invite link"), ("chat-bubble-left-right", "One shared chat"), ("shield-check", "You set the limits")];
        let perks = div().flex().flex_wrap().gap_x_5().gap_y_2().children(perks.map(|(i, t)|
            div().flex().items_center().gap_2().text_size(px(13.)).text_color(rgb(muted())).child(icon(i, accent())).child(t)));
        let works = div().flex().flex_wrap().items_center().gap_x_4().gap_y_2()
            .child(div().text_size(px(12.)).text_color(rgb(faint())).child("Works with"))
            .children(AGENTS.iter().map(|a| div().flex().items_center().gap_2().child(logo(a, 15.))
                .child(div().text_size(px(13.)).text_color(rgb(fg())).child(capital(a)))));
        let copy = div().flex().flex_col().gap_6().min_w_0().max_w(px(520.))
            .child(wordmark(20.))
            .child(div().flex().flex_col().gap_4()
                .child(div().font_family(DISPLAY_FONT).text_size(px(head)).line_height(px(head * 1.04)).font_weight(FontWeight::BOLD)
                    .child(div().child("One agent.")).child(div().child("Up to six people.")))
                .child(div().text_size(px(16.)).line_height(px(24.)).text_color(rgb(muted())).max_w(px(440.))
                    .child("Share a live coding-agent session. Everyone watches, prompts and tags each other in one chat.")))
            .child(div().flex().items_center().gap_4().flex_wrap()
                .child(primary("start", "Get started").h(px(44.)).px_6().on_click(cx.listener(|t, _, _, cx| { t.welcome = false; cx.notify(); })))
                .child(perks))
            .child(works);
        let body = div().w_full().max_w(px(1080.)).px(px(if wide { 56. } else { 24. })).py_10().flex().gap_12().items_center()
            .when(!wide, |d| d.flex_col().items_start())
            .child(div().flex_1().min_w_0().child(copy))
            .child(div().when(wide, |d| d.w(px(440.)).flex_none()).when(!wide, |d| d.w_full()).child(session_preview()));
        div().size_full().relative().child(div().id("welcome").size_full().overflow_y_scroll().window_control_area(WindowControlArea::Drag)
            .child(div().min_h(size.height).flex().items_center().justify_center().child(body)))
            .child(div().absolute().top(px(10.)).right(px(16.)).child(theme_button(cx)))
    }

    /// A deliberate two-step: nothing is deleted until the person confirms.
    fn clear_block(&self, cx: &mut Context<Self>) -> gpui::Div {
        if !self.confirm_clear {
            return div().flex().child(quiet("clear-data", "Clear local data").on_click(cx.listener(|t, _, _, cx| { t.confirm_clear = true; cx.notify(); })));
        }
        div().flex().flex_col().gap_2().p_3().rounded(px(R)).border_1().border_color(rgb(danger()))
            .child(div().font_weight(FontWeight::SEMIBOLD).text_color(rgb(danger())).child("Clear local data?"))
            .child(div().text_size(px(12.)).text_color(rgb(muted())).child("This removes your session list, usage totals and saved settings from this computer. You stay signed in. Your project folders and your account on the website are not touched."))
            .child(div().flex().gap_2()
                .child(div().id("clear-yes").h(px(30.)).px_3().flex().items_center().rounded(px(R)).cursor_pointer().bg(rgb(danger())).text_color(rgb(bg())).font_weight(FontWeight::SEMIBOLD).text_size(px(13.))
                    .child("Delete").on_click(cx.listener(|t, _, _, cx| t.clear_local(cx))))
                .child(quiet("clear-no", "Cancel").on_click(cx.listener(|t, _, _, cx| { t.confirm_clear = false; cx.notify(); }))))
    }

    fn sign_in(&mut self, window: &mut Window, cx: &mut Context<Self>) -> gpui::Div {
        div().size_full().flex().items_center().justify_center().window_control_area(WindowControlArea::Drag)
            .child(div().w_full().max_w(px(420.)).px_6().flex().flex_col().gap_5()
                .child(wordmark(26.))
                .child(div().flex().flex_col().gap_1()
                    .child(div().font_family(DISPLAY_FONT).text_size(px(24.)).font_weight(FontWeight::SEMIBOLD).child("Sign in to continue"))
                    .child(div().text_color(rgb(muted())).child("Sessions, usage and stats belong to your account. Signing in opens your browser.")))
                .child(labelled("Relay server", &self.server, window, cx))
                .child(div().flex().child(primary("signin", "Sign in with browser").on_click(cx.listener(|t, _, _, cx| t.sign_in_browser(cx)))))
                .child(div().pt_4().border_t_1().border_color(rgb(border())).flex().flex_col().gap_2()
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child("If the app does not open by itself, paste the code shown in the browser."))
                    .child(div().flex().gap_2().items_center()
                        .child(div().flex_1().child(framed(&self.code, window, cx)))
                        .child(quiet("redeem", "Continue").h(px(36.)).on_click(cx.listener(|t, _, _, cx| t.redeem_pasted(cx))))))
                .children(self.banner(cx)))
    }

    /// Re-read the agents' usage logs in the background, unless that was done in the last minute.
    fn scan_providers(&mut self) {
        if self.scanning || self.providers.as_ref().is_some_and(|r| history::now().saturating_sub(r.at) < 60_000) { return; }
        self.scanning = true;
        let tx = self.tx.clone();
        self.rt.spawn(async move {
            if let Ok(r) = tokio::task::spawn_blocking(providers::scan).await { let _ = tx.send(Msg::Providers(r)).await; }
        });
    }

    /// "Update ready": the new build is already downloaded, so restarting is all it takes.
    fn update_pill(&self, cx: &mut Context<Self>) -> Option<gpui::Div> {
        let u = self.update.as_ref()?;
        Some(div().absolute().top(px(58.)).left_0().right_0().flex().justify_center()
            .child(div().flex().items_center().gap_3().pl_4().pr_2().py_1().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(accent())).shadow_lg().text_size(px(13.))
                .child(format!("manybots {} is ready", u.version))
                .child(primary("update-now", "Restart to update").h(px(28.)).on_click(cx.listener(|t, _, _, cx| {
                    match t.update.as_ref().map(updater::apply) { Some(Ok(())) => cx.quit(), Some(Err(e)) => t.err = e, None => {} }
                    cx.notify();
                })))
                .child(ghost("update-later", "Later").on_click(cx.listener(|t, _, _, cx| { t.update = None; cx.notify(); })))))
    }

    fn banner(&self, cx: &mut Context<Self>) -> Option<gpui::Stateful<gpui::Div>> {
        (!self.err.is_empty()).then(|| {
            div().id("err").px_3().py_2().rounded(px(R)).border_1().border_color(rgb(danger())).bg(rgb(surface()))
                .text_color(rgb(danger())).text_size(px(13.)).cursor_pointer().child(self.err.clone())
                .on_click(cx.listener(|t, _, _, cx| { t.err.clear(); cx.notify(); }))
        })
    }

    fn home(&mut self, window: &mut Window, cx: &mut Context<Self>) -> gpui::Div {
        let vw = window.viewport_size().width;
        let narrow = vw < px(720.);
        let rail_w = if vw < px(960.) { 232. } else { 272. };

        // sidebar pieces
        let nav = div().flex().when(narrow, |d| d.flex_wrap().gap_1()).when(!narrow, |d| d.flex_col().gap_1()).children([
            ("start", "plus", "Start a session"), ("join", "arrow-right-end-on-rectangle", "Join a session"), ("usage", "chart-bar", "Usage"),
        ].map(|(key, ic, text)| {
            let on = self.home_tab == key;
            div().id(SharedString::from(format!("nav-{key}"))).h(px(36.)).px_3().flex().items_center().gap_3().rounded(px(R)).cursor_pointer()
                .text_size(px(14.)).when(on, |d| d.bg(rgb(raised())).text_color(rgb(fg())).font_weight(FontWeight::MEDIUM)).when(!on, |d| d.text_color(rgb(muted())).hover(|s| s.bg(rgb(raised())).text_color(rgb(fg()))))
                .child(icon(ic, if on { accent() } else { muted() })).child(text)
                .on_click(cx.listener(move |t, _, _, cx| { t.home_tab = key; if key == "usage" { t.scan_providers(); } cx.notify(); }))
        }));
        let mut recent = div().flex().flex_col().gap_1().child(label("Recent sessions"));
        let hq = self.hsearch.read(cx).text();
        let in_title = |e: &history::Entry| extras::contains(&e.title, &hq);
        let in_chat = |e: &history::Entry| self.index.get(&e.joined.id).is_some_and(|t| extras::contains(t, &hq));
        if !self.history.is_empty() { recent = recent.child(framed(&self.hsearch, window, cx)); }
        if self.history.is_empty() {
            recent = recent.child(div().text_size(px(12.)).text_color(rgb(faint())).child("Sessions you start or join show up here."));
        } else if !hq.is_empty() && !self.history.iter().any(|e| in_title(e) || in_chat(e)) {
            recent = recent.child(div().text_size(px(12.)).text_color(rgb(faint())).child("No session mentions that."));
        }
        for (i, e) in self.history.iter().enumerate().filter(|(_, e)| hq.is_empty() || in_title(e) || in_chat(e)).take(20) {
            let by_chat = !hq.is_empty() && !in_title(e);
            let title = if e.title.is_empty() { format!("{} session", capital(&e.joined.agent)) } else { e.title.clone() };
            recent = recent.child(div().id(SharedString::from(format!("hist-{i}"))).px_2().py_1().rounded(px(R)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                .flex().items_center().gap_2()
                .child(logo(&e.joined.agent, 14.))
                .child(div().flex_1().min_w_0().flex().flex_col()
                    .child(div().truncate().text_size(px(13.)).text_color(rgb(fg())).child(title))
                    .child(div().truncate().text_size(px(11.)).text_color(rgb(muted())).child(if by_chat { format!("{} · found in the conversation", history::ago(e.ts)) } else { format!("{} · {}", e.joined.role, history::ago(e.ts)) })))
                .on_click(cx.listener(move |t, _, _, cx| t.reopen(i, cx))));
        }
        let machine = div().flex().flex_col().gap_2().child(label("On this machine"))
            .children(AGENTS.iter().map(|a| status_row(a, self.status.get(*a))));
        let open_tabs = (!self.tab_ids.is_empty()).then(|| {
            let mut d = div().flex().flex_col().gap_1().child(label("Open tabs"));
            for id in &self.tab_ids {
                let (go, close) = (id.clone(), id.clone());
                let agent = self.sess_by(id).map(|s| s.j.agent.clone()).unwrap_or_default();
                let busy = self.sess_by(id).is_some_and(|s| s.busy);
                d = d.child(div().px_2().py_1().rounded(px(R)).flex().items_center().gap_2().hover(|s| s.bg(rgb(raised())))
                    .child(div().id(SharedString::from(format!("open-{id}"))).flex_1().min_w_0().flex().items_center().gap_2().cursor_pointer()
                        .child(logo(&agent, 14.)).child(div().min_w_0().truncate().text_size(px(13.)).child(self.tab_title(id))).when(busy, |d| d.child(dot(accent())))
                        .on_click(cx.listener(move |t, _, _, cx| t.switch_to(&go, cx))))
                    .child(div().id(SharedString::from(format!("open-x-{id}"))).size(px(18.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(border())))
                        .child(icon("x-mark", muted())).on_click(cx.listener(move |t, _, _, cx| t.close_tab(&close, cx)))));
            }
            d
        });
        let scroller = div().flex().flex_col().gap_6().children(open_tabs).child(machine).child(recent).child(self.clear_block(cx));

        // main content
        let (title, sub) = match self.home_tab {
            "join" => ("Join a session", "Paste the invite link someone sent you."),
            "usage" => ("", ""),
            _ => ("Start a session", "Pick an agent, decide who runs it, then share the invite link."),
        };
        let content: gpui::Div = match self.home_tab {
            "join" => self.join_panel(window, cx),
            "usage" => usage_dashboard(narrow, self.providers.as_ref(), self.scanning),
            _ => self.start_panel(narrow, cx),
        };
        let heading = (!title.is_empty()).then(|| div().flex().flex_col().gap_1()
            .child(div().font_family(DISPLAY_FONT).text_size(px(30.)).font_weight(FontWeight::BOLD).child(title))
            .child(div().text_color(rgb(muted())).child(sub)));
        let pad = if narrow { 20. } else { 40. };
        let main = div().flex().flex_col().gap_6().min_w_0().w_full().max_w(px(760.)).px(px(pad)).pt(px(if narrow { 20. } else { 44. })).pb_10()
            .children(heading).child(content).children(self.banner(cx));

        let body = if narrow {
            div().id("home-scroll").overflow_y_scroll().size_full().flex().flex_col()
                .child(div().flex().flex_col().gap_4().bg(rgb(surface())).p_5().pt(px(44.)).border_b_1().border_color(rgb(border()))
                    .window_control_area(WindowControlArea::Drag).child(wordmark(20.)).child(nav))
                .child(main)
                .child(div().flex().flex_col().gap_6().p_5().border_t_1().border_color(rgb(border())).child(scroller).child(self.account_block(cx)))
                .into_any_element()
        } else {
            let rail = div().w(px(rail_w)).h_full().flex_none().flex().flex_col().bg(rgb(surface())).border_r_1().border_color(rgb(border()))
                .child(div().flex().flex_col().gap_5().px_5().pt(px(44.)).pb_4().window_control_area(WindowControlArea::Drag)
                    .child(wordmark(20.)).child(nav))
                .child(div().id("rail-scroll").flex_1().min_h_0().overflow_y_scroll().px_5().py_4().border_t_1().border_color(rgb(border())).child(scroller))
                .child(div().p_4().border_t_1().border_color(rgb(border())).child(self.account_block(cx)));
            div().flex().size_full().child(rail)
                .child(div().id("home-scroll").overflow_y_scroll().flex_1().h_full().min_w_0().child(main)).into_any_element()
        };
        div().size_full().relative().child(body).child(div().absolute().top(px(10.)).right(px(16.)).child(theme_button(cx)))
    }

    /// A titled group of controls on the home screen.
    fn card(title: &str, body: gpui::Div) -> gpui::Div {
        div().flex().flex_col().gap_3().p_5().rounded(px(R + 4.)).bg(rgb(surface())).border_1().border_color(rgb(border()))
            .child(div().font_weight(FontWeight::SEMIBOLD).child(title.to_string())).child(body)
    }

    /// One numbered stage of starting a session: a badge, a title with a hint, then the controls.
    fn step(n: u32, title: &str, hint: &str, body: gpui::Div) -> gpui::Div {
        div().flex().gap_4()
            .child(div().size(px(26.)).flex_none().mt_0p5().rounded_full().bg(rgb(raised())).flex().items_center().justify_center().text_size(px(12.))
                .font_weight(FontWeight::SEMIBOLD).text_color(rgb(accent())).child(n.to_string()))
            .child(div().flex_1().min_w_0().flex().flex_col().gap_3()
                .child(div().flex().flex_col().gap_0p5()
                    .child(div().text_size(px(16.)).font_weight(FontWeight::SEMIBOLD).child(title.to_string()))
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child(hint.to_string())))
                .child(body))
    }

    /// A settings line: name and what it does on the left, the control on the right.
    fn setting(name: &str, desc: &str, control: gpui::Div) -> gpui::Div {
        div().flex().items_center().justify_between().gap_4().py_3().border_t_1().border_color(rgb(border()))
            .child(div().flex_1().min_w_0().flex().flex_col().gap_0p5()
                .child(div().text_size(px(13.)).font_weight(FontWeight::MEDIUM).child(name.to_string()))
                .child(div().text_size(px(12.)).text_color(rgb(muted())).child(desc.to_string())))
            .child(div().flex_none().child(control))
    }

    fn start_panel(&mut self, narrow: bool, cx: &mut Context<Self>) -> gpui::Div {
        let mut picks = div().flex().gap_3().when(narrow, |d| d.flex_col());
        for a in AGENTS {
            let on = self.agent == a;
            let (color, text) = status_look(self.status.get(a));
            picks = picks.child(div().id(SharedString::from(format!("agent-{a}"))).flex_1().min_w_0().p_4().rounded(px(R)).cursor_pointer().flex().flex_col().gap_3()
                .border_1().border_color(rgb(if on { accent() } else { border() })).bg(rgb(if on { raised() } else { surface() })).hover(|s| s.bg(rgb(raised())))
                .child(div().flex().items_center().justify_between().child(logo(a, 22.)).when(on, |d| d.child(icon("check", accent()))))
                .child(div().flex().flex_col().gap_0p5()
                    .child(div().font_weight(FontWeight::SEMIBOLD).child(capital(a)))
                    .child(div().flex().items_center().gap_2().text_size(px(12.)).text_color(rgb(muted())).child(dot(color)).child(text)))
                .on_click(cx.listener(move |t, _, _, cx| { t.agent = a; cx.notify(); })));
        }

        let mut modes = div().flex().gap_3().when(narrow, |d| d.flex_col());
        for (key, title, note) in [
            ("host", "Host runs", "Every prompt runs on your machine and your plan. Guests need nothing installed."),
            ("local", "Everyone runs their own", "Each person's prompts run on their own machine and plan. Everyone needs the agent installed, and files stay local."),
        ] {
            let on = self.mode == key;
            modes = modes.child(div().id(SharedString::from(format!("mode-{key}"))).flex_1().min_w_0().p_4().rounded(px(R)).cursor_pointer().flex().gap_3()
                .border_1().border_color(rgb(if on { accent() } else { border() })).bg(rgb(if on { raised() } else { surface() })).hover(|s| s.bg(rgb(raised())))
                .child(div().size(px(16.)).flex_none().mt_0p5().rounded_full().border_1().border_color(rgb(if on { accent() } else { faint() })).flex().items_center().justify_center()
                    .when(on, |d| d.child(dot(accent()))))
                .child(div().flex_1().min_w_0().flex().flex_col().gap_1()
                    .child(div().font_weight(FontWeight::SEMIBOLD).child(title))
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child(note)))
                .on_click(cx.listener(move |t, _, _, cx| { t.mode = key; cx.notify(); })));
        }

        let folder = self.folder_label();
        let workspace = div().flex().flex_col()
            .child(Self::setting("Working folder", "The agent can read and change files here. Anyone you let prompt in host mode can ask it to.",
                div().flex().items_center().gap_2()
                    .child(div().px_3().h(px(30.)).max_w(px(200.)).truncate().flex().items_center().rounded(px(R)).bg(rgb(bg())).border_1().border_color(rgb(border())).font_family(CHAT_FONT).text_size(px(12.)).child(folder.clone()))
                    .child(quiet("pick", "Choose folder").on_click(cx.listener(|t, _, _, cx| t.choose_folder(cx))))))
            .child(Self::setting("Model and controls", "Which model answers, how hard it thinks, and its limits.",
                div().flex().gap_2().child(model_button(self, self.agent, cx)).child(controls_button(self.agent, cx))))
            .child(div().flex().flex_col().gap_2().py_3().border_t_1().border_color(rgb(border()))
                .child(div().text_size(px(13.)).font_weight(FontWeight::MEDIUM).child("Agent access"))
                .child(access_control(self, cx)));

        let summary = format!("{} · {} · {}", capital(self.agent), if self.mode == "host" { "host runs" } else { "everyone runs their own" }, folder);
        div().flex().flex_col().gap_8()
            .child(Self::step(1, "Pick an agent", "It runs on the machine of whoever runs the prompt.", picks))
            .child(Self::step(2, "Decide who runs it", "You can invite people either way.", modes))
            .child(Self::step(3, "Set up the workspace", "Where it works and what it may touch.", workspace))
            .child(match self.carry_prompt.clone() {
                None => div().flex().flex_wrap().items_center().justify_between().gap_4().p_4().rounded(px(R + 4.)).bg(rgb(surface())).border_1().border_color(rgb(border()))
                    .child(div().min_w_0().truncate().text_size(px(13.)).text_color(rgb(muted())).child(summary))
                    .child(primary("create", "Create session").h(px(40.)).px_6().on_click(cx.listener(|t, _, _, cx| t.create(cx)))),
                Some((title, names)) => div().flex().flex_col().gap_3().p_4().rounded(px(R + 4.)).bg(rgb(surface())).border_1().border_color(rgb(accent()))
                    .child(div().font_weight(FontWeight::SEMIBOLD).child(format!("Carry your teammates over from \"{title}\"?")))
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child(format!("{} would be added to the new session automatically, with the same roles. They need manybots open on that session to be added.", names.join(", "))))
                    .child(div().flex().flex_wrap().gap_2()
                        .child(primary("carry-yes", "Yes, add them").h(px(36.)).px_5().on_click(cx.listener(|t, _, _, cx| t.create_now(true, cx))))
                        .child(quiet("carry-no", "No, start fresh").h(px(36.)).on_click(cx.listener(|t, _, _, cx| t.create_now(false, cx))))
                        .child(ghost("carry-cancel", "Cancel").h(px(36.)).on_click(cx.listener(|t, _, _, cx| { t.carry_prompt = None; cx.notify(); })))),
            })
    }

    fn join_panel(&mut self, window: &mut Window, cx: &mut Context<Self>) -> gpui::Div {
        let form = div().flex().flex_col().gap_4()
            .child(div().flex().flex_wrap().gap_3()
                .child(div().flex_1().min_w(px(220.)).child(labelled("Invite link", &self.link, window, cx)))
                .child(div().w(px(180.)).flex_none().child(labelled("Your name", &self.name, window, cx))))
            .child(div().flex().child(primary("join", "Join session").on_click(cx.listener(|t, _, _, cx| t.join(cx)))));
        Self::card("Invite", form)
    }

    fn session(&mut self, window: &mut Window, cx: &mut Context<Self>) -> gpui::Div {
        let people = self.people();
        let (is_cmd, sugg) = self.suggestions(cx);
        let hits = if self.find_open { self.find_hits(cx) } else { vec![] };
        let folder = self.folder_label();
        let my_img = self.avatar.as_ref();
        let s = self.s.as_ref().unwrap();
        let owner = s.j.role == "owner";
        let viewer = s.j.role == "viewer";
        let runs_here = !s.archived && (s.j.mode == "local" || s.room.runner == s.j.mid);
        let avatar = |mid: Option<&str>| mid.and_then(|id| s.avatars.get(id).or_else(|| if id == s.j.mid { my_img } else { None }));
        let agent = s.j.agent.clone();
        let me = tag(&s.me);
        let mut known = people.clone();
        known.push(me.clone());
        let who = if s.archived { "Replay".into() } else if s.j.mode == "local" { "Everyone runs locally".into() }
            else if runs_here { "You run the agent".into() }
            else { s.room.members.iter().find(|m| m.mid == s.room.runner).map_or("Runner offline".into(), |m| format!("{} runs the agent", base(&m.name))) };

        let narrow = window.viewport_size().width < px(760.);
        let known_agent: &'static str = AGENTS.iter().find(|a| **a == agent).copied().unwrap_or("claude");
        let rule = || div().w(px(1.)).h(px(18.)).flex_none().mx_1().bg(rgb(border()));
        let mut bar = div().h(px(52.)).pr_4().pl(px(BAR_PAD)).flex().flex_nowrap().items_center().gap_1().overflow_hidden().border_b_1().border_color(rgb(border())).bg(rgb(surface()))
            .window_control_area(WindowControlArea::Drag)
            .child(ghost("back", "").w(px(30.)).px_0().justify_center().on_click(cx.listener(|t, _, _, cx| t.go_home(cx))))
            .child(div().flex().flex_none().items_center().gap_2().px_1().child(logo(&agent, 16.)).child(div().font_weight(FontWeight::SEMIBOLD).child(capital(&agent))))
            .when(!narrow, |d| d.child(div().min_w_0().truncate().px_2().text_color(rgb(faint())).text_size(px(12.)).child(who)));
        if runs_here {
            bar = bar.child(rule())
                .child(ghost("folder", &folder).max_w(px(150.)).on_click(cx.listener(|t, _, _, cx| t.choose_folder(cx))))
                .when(!narrow, |d| d.child(ghost("model-btn", &model_label(self, known_agent)).max_w(px(140.)).on_click(cx.listener(move |t, _, _, cx| { t.model_menu = Some(known_agent.into()); cx.notify(); }))))
                .child(ghost("controls-btn", "").w(px(30.)).px_0().justify_center().on_click(cx.listener(move |t, _, _, cx| t.open_controls(known_agent, cx))))
                .child(rule())
                .child(ghost("files-btn", "Files").on_click(cx.listener(|t, _, _, cx| t.toggle_files(cx))))
                .child(ghost("terminal-btn", if narrow { "" } else { "Terminal" }).on_click(cx.listener(|t, _, w, cx| t.toggle_terminal(w, cx))))
                .child(ghost("browser-btn", if narrow { "" } else { "Browser" }).on_click(cx.listener(|t, _, _, cx| t.open_browser(cx))))
                .child(ghost("git-btn", "Git").on_click(cx.listener(|t, _, w, cx| t.toggle_git(w, cx))));
            if undo::has_last(&s.j.id) { bar = bar.child(ghost("undo-btn", "Undo last run").on_click(cx.listener(|t, _, _, cx| t.undo_last(cx)))); }
        }
        bar = bar.child(div().flex_1().min_w(px(0.)))
            .when(!narrow, |d| d.child(div().flex().flex_none().items_center().gap_2().px_2().text_size(px(12.)).text_color(rgb(muted())).child(dot(0x3fb950)).child(format!("{} online", s.room.members.len()))))
            .child(ghost("usage-btn", &usage_label(&s.stats)).on_click(cx.listener(|t, _, _, cx| t.toggle_usage(cx))))
            .child(ghost("theme-btn", "").w(px(30.)).px_0().justify_center().on_click(cx.listener(|t, _, _, cx| t.toggle_theme_menu(cx))));
        if owner && !s.archived {
            bar = bar.child(primary("share-menu-btn", "Share").h(px(30.)).ml_1().on_click(cx.listener(|t, _, _, cx| { t.share_menu = !t.share_menu; cx.notify(); })));
        } else {
            bar = bar.child(div().px_2().py_0p5().ml_1().rounded(px(R)).bg(rgb(raised())).text_size(px(12.)).text_color(rgb(muted())).child(s.j.role.clone()));
        }
        let mut people_bar = div().flex().flex_wrap().items_center().gap_3().px_5().py_2();
        if !s.archived {
            for p in &s.room.members {
                let state = if p.typing { "typing" } else if p.mid == s.room.runner && s.busy && s.j.mode == "host" { "running" } else { "watching" };
                let mut person = div().flex().items_center().gap_2().text_size(px(12.))
                    .child(face(base(&p.name), "", avatar(Some(&p.mid))))
                    .child(format!("{} · {state}", base(&p.name)));
                if owner && s.j.mode == "host" && !s.busy && p.willing && s.room.runner != p.mid {
                    let mid = p.mid.clone();
                    person = person.child(quiet(format!("give-{mid}"), "Hand off")
                        .on_click(cx.listener(move |t, _, _, _| t.control("handoff", mid.clone(), String::new()))));
                }
                people_bar = people_bar.child(person);
            }
            if s.room.watchers > 0 {
                people_bar = people_bar.child(div().text_size(px(12.)).text_color(rgb(muted()))
                    .child(format!("{} watching on the web", s.room.watchers)));
            }
            if owner && s.j.mode == "host" && !s.busy && s.room.runner != s.j.mid {
                let mid = s.j.mid.clone();
                people_bar = people_bar.child(quiet("take-back", "Take back agent")
                    .on_click(cx.listener(move |t, _, _, _| t.control("handoff", mid.clone(), String::new()))));
            }
            if !owner && !viewer && s.j.mode == "host" {
                let willing = s.willing.clone();
                let enabled = willing.load(Ordering::Relaxed);
                let ready = self.ready(&agent);
                people_bar = people_bar.child(quiet("volunteer", if enabled { "Stop offering to run" } else if ready { "Offer to run on this Mac" } else { "Agent unavailable on this Mac" })
                    .on_click(cx.listener(move |_, _, _, cx| { if enabled || ready { willing.store(!enabled, Ordering::Relaxed); cx.notify(); } })));
            }
        }

        let busy = s.busy;
        let empty = s.lines.iter().all(|l| matches!(l, Line::Note(_)));
        let mut rows: Vec<gpui::AnyElement> = vec![];
        for l in &s.lines {
            rows.push(match l {
                Line::Note(t) => div().w_full().flex().justify_center().py_1().text_size(px(12.)).text_color(rgb(faint())).child(t.clone()).into_any_element(),
                Line::Tool(t) => tool_row(t, s.open.contains(&t.id), cx).into_any_element(),
                Line::Files(id, f) => files_row(id, f, s, cx).into_any_element(),
                Line::Chat { who, text, mid } => {
                    let mine = mentions(text, &known).iter().any(|(_, k)| k.eq_ignore_ascii_case(&me));
                    div().flex().gap_3().py_2().px_2().rounded(px(R)).bg(rgb(surface()))
                        .when(mine, |d| d.border_l_2().border_color(rgb(accent())))
                        .child(face(who, "", avatar(mid.as_deref())))
                        .child(div().flex_1().min_w_0().flex().flex_col().gap_0p5()
                            .child(div().text_size(px(12.)).font_weight(FontWeight::MEDIUM).text_color(rgb(muted())).child(who.clone()))
                            .child(rich(text, &known, &me))).into_any_element()
                }
                Line::Msg { who, text, mid } => {
                    let is_agent = mid.is_none() && *who == agent;
                    let failed = who == "!";
                    let tag_text = if failed { "error".to_string() } else { capital(who) };
                    let mine = !is_agent && mentions(text, &known).iter().any(|(_, k)| k.eq_ignore_ascii_case(&me));
                    div().flex().gap_3().py_2()
                        .when(mine, |d| d.border_l_2().border_color(rgb(accent())).pl_2())
                        .child(face(who, if is_agent { &agent } else { "" }, avatar(mid.as_deref())))
                        .child(div().flex_1().min_w_0().flex().flex_col().gap_0p5()
                            .child(div().text_size(px(12.)).font_weight(FontWeight::MEDIUM)
                                .text_color(rgb(if failed { danger() } else if is_agent { accent() } else { muted() })).child(tag_text))
                            .child(prose(text, &known, &me, cx))).into_any_element()
                }
            });
        }
        let rows: Vec<gpui::AnyElement> = rows.into_iter().enumerate().map(|(i, r)| if hits.contains(&i) {
            div().border_l_2().border_color(rgb(accent())).bg(rgb(surface())).child(r).into_any_element()
        } else { r }).collect();
        let mut log = div().id("log").font_family(CHAT_FONT).text_size(px(13.)).flex_1().min_h_0().overflow_y_scroll().track_scroll(&self.log).px_5().py_4().flex().flex_col();
        if empty {
            log = log.child(div().m_auto().flex().flex_col().items_center().gap_1()
                .child(div().text_size(px(16.)).font_weight(FontWeight::MEDIUM).child(if viewer { "Waiting for the first prompt" } else { "Nothing here yet" }))
                .child(div().text_color(rgb(muted())).child(if viewer { "You will see everything as it happens." } else { "Send a prompt and everyone in the session watches it run." })));
        }
        log = log.children(rows);

        for proposal in &s.proposals {
            let (Some(id), Some(mid)) = (&proposal.id, &proposal.mid) else { continue };
            if !owner && mid != &s.j.mid { continue; }
            let mut card = div().my_2().p_3().border_1().border_color(rgb(border())).rounded(px(R)).flex().flex_col().gap_2()
                .child(format!("{} · awaiting owner approval", proposal.who.as_deref().unwrap_or_default()))
                .child(proposal.text.clone().unwrap_or_default());
            if owner {
                let mut buttons = div().flex().gap_2();
                for (action, label) in [("approve", "Approve prompt"), ("reject", "Reject")] {
                    let (mid, id) = (mid.clone(), id.clone());
                    buttons = buttons.child(quiet(format!("{action}-{id}"), label)
                        .on_click(cx.listener(move |t, _, _, _| t.control(action, mid.clone(), id.clone()))));
                }
                card = card.child(buttons);
            }
            log = log.child(card);
        }

        let working = busy.then(|| div().flex().items_center().gap_2().py_2().pl(px(40.)).text_size(px(12.)).text_color(rgb(muted()))
            .child(dot(accent()).with_animation("pulse", Animation::new(std::time::Duration::from_millis(1200)).repeat().with_easing(pulsating_between(0.3, 1.0)), |d, t| d.opacity(t)))
            .child(format!("{} is working", capital(&agent))));

        let sel = self.sugg_sel.min(sugg.len().saturating_sub(1));
        let picker = (!sugg.is_empty()).then(|| {
            let mut p = div().mx_5().mb_2().flex().flex_col().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border())).p_1();
            for (i, (name, desc)) in sugg.iter().enumerate() {
                p = p.child(div().id(SharedString::from(format!("sg-{i}"))).px_2().py_1().rounded(px(6.)).cursor_pointer().flex().gap_3().items_center()
                    .when(i == sel, |d| d.bg(rgb(raised())))
                    .hover(|s| s.bg(rgb(raised())))
                    .child(div().flex_none().font_family(CHAT_FONT).text_size(px(12.)).text_color(rgb(if is_cmd { fg() } else { accent() })).child(name.clone()))
                    .child(div().min_w_0().truncate().text_size(px(12.)).text_color(rgb(muted())).child(desc.clone()))
                    .on_click(cx.listener(move |t, _, _, cx| t.apply(i, cx))));
            }
            p.child(div().px_2().pt_1().text_size(px(11.)).text_color(rgb(faint())).child("Up and down to move, Tab or Enter to pick"))
        });

        let hint = if viewer { "Watch-only link. Start a message with @name to talk to someone." }
            else { "Start with @name to message a teammate instead of the agent. Type / for skills and commands." };
        let can_attach = runs_here && !viewer && (s.j.mode == "local" || owner);
        let chips = (!self.attachments.is_empty()).then(|| {
            let mut row = div().flex().flex_wrap().gap_2();
            for (i, p) in self.attachments.iter().enumerate() {
                let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.display().to_string());
                row = row.child(div().flex().items_center().gap_2().h(px(26.)).pl_2().pr_1().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border())).text_size(px(12.))
                    .child(icon("paper-clip", muted())).child(div().max_w(px(220.)).truncate().child(name))
                    .child(div().id(SharedString::from(format!("att-x-{i}"))).size(px(18.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                        .child(icon("x-mark", muted())).on_click(cx.listener(move |t, _, _, cx| { if i < t.attachments.len() { t.attachments.remove(i); } cx.notify(); }))));
            }
            row
        });
        let ctx_meter = s.stats.ctx.map(|c| match s.stats.ctx_max.filter(|m| *m > 0) {
            Some(m) => {
                let frac = (c as f32 / m as f32).clamp(0.0, 1.0);
                let color = if frac >= 0.9 { danger() } else if frac >= 0.75 { warn() } else { accent() };
                div().flex().items_center().gap_2().flex_none().text_size(px(11.)).text_color(rgb(muted()))
                    .child(format!("Context {} of {}", fmt_tokens(c), fmt_tokens(m)))
                    .child(div().w(px(64.)).h(px(5.)).rounded_full().bg(rgb(raised())).child(div().h_full().w(gpui::relative(frac.max(0.03))).rounded_full().bg(rgb(color))))
            }
            None => div().flex_none().text_size(px(11.)).text_color(rgb(muted())).child(format!("Context {} tokens", fmt_tokens(c))),
        });
        let queue = self.queue_row(cx);
        let composer = div().font_family(CHAT_FONT).px_5().pt_3().pb_3().border_t_1().border_color(rgb(border())).flex().flex_col().gap_2()
            .children(queue)
            .children(chips)
            .child(div().flex().gap_3()
                .child(div().flex_1().child(framed(&self.prompt, window, cx)))
                .when(can_attach, |d| d.child(quiet("attach-btn", if narrow { "" } else { "Attach" }).h(px(36.)).on_click(cx.listener(|t, _, _, cx| t.attach_files(cx)))))
                .child(quiet("tools-btn", if narrow { "Tools" } else { "Commands & tools" }).h(px(36.)).on_click(cx.listener(|t, _, _, cx| t.toggle_tools(cx))))
                .when(!viewer && cfg!(target_os = "macos"), |d| d.child(quiet("voice-btn", if self.voice.is_some() { "Stop listening" } else if narrow { "Mic" } else { "Voice" }).h(px(36.)).on_click(cx.listener(|t, _, _, cx| t.toggle_voice(cx)))))
                .child(if busy && runs_here {
                    div().id("stop").h(px(34.)).px_4().flex().items_center().gap_2().rounded(px(R)).cursor_pointer().bg(rgb(danger())).text_color(rgb(bg())).font_weight(FontWeight::SEMIBOLD)
                        .hover(|s| s.opacity(0.9)).child(icon("stop", bg())).child("Stop").on_click(cx.listener(|t, _, _, cx| { t.stop_run(); cx.notify(); })).into_any_element()
                } else {
                    primary("send", if !owner && !viewer { "Propose / send" } else if busy { "Queue" } else { "Send" }).on_click(cx.listener(|t, _, _, cx| t.send(cx))).into_any_element()
                }))
            .child(div().flex().items_center().justify_between().gap_3()
                .child(div().flex_1().min_w_0().text_size(px(11.)).text_color(rgb(faint())).child(hint)).children(ctx_meter));
        let err = self.banner(cx).map(|b| div().px_5().pb_2().child(b));
        let dark = theme::is_dark();
        let t_mins = self.link_mins;
        let share_confirm = s.confirming_share.then(|| div().px_5().py_2().flex().gap_3().items_center()
            .child(if t_mins == 0 { "Anyone with the link can read the chat until you revoke it.".to_string() } else { format!("Anyone with the link can read the chat for {}.", span_label(t_mins)) })
            .child(quiet("confirm-share", "Copy browser link").on_click(cx.listener(|t, _, _, cx| t.share(cx))))
            .child(quiet("cancel-share", "Cancel").on_click(cx.listener(|t, _, _, cx| {
                if let Some(s) = &mut t.s { s.confirming_share = false; }
                cx.notify();
            }))));
        let archived = s.archived;
        let term_panel = self.term_open.then(|| self.term_panel(dark, window, cx));
        let files = self.files_panel(window, cx);
        let find_bar = self.find_bar(window, cx);
        let tabs = self.tab_strip(cx);
        let split = if window.viewport_size().width > px(1000.) { self.split_pane(cx) } else { None };
        let chat = div().flex().flex_col().flex_1().min_w_0().h_full().children(share_confirm).children(find_bar)
            .when(!archived, |d| d.child(people_bar))
            .child(log.children(working)).children(term_panel).children(err)
            .when(!archived, |d| d.children(picker).child(composer));
        div().flex().flex_col().size_full().child(bar).children(tabs).child(div().flex().flex_1().min_h_0().children(files).child(chat).children(split))
    }
}

/// What the command palette can do.
#[derive(Clone, Debug, PartialEq)]
enum Pal {
    Home, NewTab, CloseTab, Tab(String), Split(Option<String>), Terminal, Browser, Tools, Usage, Theme, Git, Find, Stop, Undo, Voice, Attach, Folder,
    Start, Join, Prompt(usize),
}

/// The plain text of a chat line, for searching.
fn line_text(l: &Line) -> String {
    match l {
        Line::Msg { text, .. } | Line::Chat { text, .. } => text.clone(),
        Line::Note(t) => t.clone(),
        Line::Tool(t) => format!("{} {} {}", t.name, t.summary, t.detail),
        Line::Files(_, f) => f.iter().map(|c| c.path.as_str()).collect::<Vec<_>>().join(" "),
    }
}

/// Single-quoted for a shell.
fn shell_quote(s: &str) -> String { format!("'{}'", s.replace('\'', "'\\''")) }

impl Root {
    fn tab_title(&self, sid: &str) -> String {
        let agent = self.s.iter().chain(self.parked.iter()).find(|s| s.j.id == sid).map(|s| capital(&s.j.agent)).unwrap_or_default();
        match self.history.iter().find(|h| h.joined.id == sid).map(|h| h.title.as_str()).filter(|t| !t.is_empty()) {
            Some(t) => t.chars().take(28).collect(),
            None => format!("{agent} session"),
        }
    }

    fn sess_by(&self, sid: &str) -> Option<&Sess> { self.s.iter().chain(self.parked.iter()).find(|s| s.j.id == sid) }

    // ---- links in the chat ----

    #[cfg(target_os = "macos")]
    fn open_browser_at(&mut self, url: &str, cx: &mut Context<Self>) {
        if let Some(h) = self.browser && h.update(cx, |b, w, cx| { b.navigate(url, cx); w.activate_window(); }).is_ok() { return; }
        self.open_browser(cx);
        if let Some(h) = self.browser { let _ = h.update(cx, |b, _, cx| b.navigate(url, cx)); }
    }

    // No in-app browser off macOS: hand the link to the system browser.
    #[cfg(not(target_os = "macos"))]
    fn open_browser_at(&mut self, url: &str, cx: &mut Context<Self>) { cx.open_url(url); }

    /// Addresses open in the built-in browser. Files open in the terminal: an editor if $EDITOR is set, otherwise a pager.
    fn open_link(&mut self, t: links::Target, window: &mut Window, cx: &mut Context<Self>) {
        match t {
            links::Target::Url(u) => self.open_browser_at(&u, cx),
            links::Target::Path(p) => {
                let home = std::path::PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into()));
                let full = if let Some(rest) = p.strip_prefix("~/") { home.join(rest) }
                    else if p.starts_with('/') { std::path::PathBuf::from(&p) }
                    else { self.folder.lock().unwrap().clone().unwrap_or(home).join(&p) };
                if !full.exists() { self.err = format!("{p} is not on this machine."); return cx.notify(); }
                let q = shell_quote(&full.display().to_string());
                let cmd = if full.is_dir() { format!("cd {q} && ls") } else { format!("${{EDITOR:-less}} {q}") };
                self.run_in_terminal(&cmd, window, cx);
            }
        }
    }

    // ---- find in chat ----

    fn find_hits(&self, cx: &App) -> Vec<usize> {
        let q = self.find.read(cx).text().to_lowercase();
        let Some(s) = &self.s else { return vec![] };
        if q.is_empty() { return vec![]; }
        s.lines.iter().enumerate().filter(|(_, l)| line_text(l).to_lowercase().contains(&q)).map(|(i, _)| i).collect()
    }

    fn scroll_to_hit(&mut self, cx: &App) {
        let hits = self.find_hits(cx);
        let Some(s) = &self.s else { return };
        let off = usize::from(s.lines.iter().all(|l| matches!(l, Line::Note(_)))); // the empty-state block comes first
        if let Some(i) = hits.get(self.find_at % hits.len().max(1)) { self.log.scroll_to_item(i + off); }
    }

    fn step_hit(&mut self, forward: bool, cx: &mut Context<Self>) {
        let n = self.find_hits(cx).len();
        if n == 0 { return; }
        self.find_at = if forward { (self.find_at + 1) % n } else { (self.find_at + n - 1) % n };
        self.scroll_to_hit(cx);
        cx.notify();
    }

    fn toggle_find(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.s.is_none() { return; }
        self.find_open = !self.find_open;
        let target = if self.find_open { self.find.focus_handle(cx) } else { self.prompt.focus_handle(cx) };
        window.focus(&target);
        cx.notify();
    }

    // ---- command palette ----

    fn palette_items(&self, cx: &App) -> Vec<(String, String, Pal)> {
        let mut v: Vec<(String, String, Pal)> = vec![];
        let mut add = |label: String, hint: &str, p: Pal| v.push((label, keys(hint), p));
        if let Some(s) = &self.s {
            if s.busy { add("Stop the agent".into(), "Cmd+.", Pal::Stop); }
            if undo::has_last(&s.j.id) { add("Undo the last run".into(), "put files back", Pal::Undo); }
            add("Find in this chat".into(), "Cmd+F", Pal::Find);
            add("Git: branch, commit, push".into(), "", Pal::Git);
            if cfg!(target_os = "macos") { add("Dictate a prompt".into(), "voice", Pal::Voice); }
            add("Attach files".into(), "", Pal::Attach);
            add("Choose working folder".into(), "", Pal::Folder);
            add("Show or hide the terminal".into(), "Cmd+J", Pal::Terminal);
            add("Open the browser".into(), "", Pal::Browser);
            add("Commands, tools and saved prompts".into(), "Cmd+/", Pal::Tools);
            add("Usage and budget".into(), "Cmd+Shift+U", Pal::Usage);
            if self.tab_ids.len() > 1 {
                add(if self.split.is_some() { "Close split view".into() } else { "Split view".into() }, "two sessions side by side", Pal::Split(None));
                for id in &self.tab_ids { if self.s.as_ref().is_none_or(|a| a.j.id != *id) {
                    add(format!("Go to: {}", self.tab_title(id)), "tab", Pal::Tab(id.clone()));
                    add(format!("Split with: {}", self.tab_title(id)), "split view", Pal::Split(Some(id.clone())));
                } }
            }
            add("Close this tab".into(), "", Pal::CloseTab);
            for (i, p) in self.saved.iter().enumerate() { add(format!("Prompt: {}", p.name), "saved prompt", Pal::Prompt(i)); }
        } else {
            for id in &self.tab_ids { add(format!("Go to: {}", self.tab_title(id)), "tab", Pal::Tab(id.clone())); }
        }
        add("Sessions".into(), "Cmd+[", Pal::Home);
        add("New tab".into(), "Cmd+T", Pal::NewTab);
        add("Start a session".into(), "", Pal::Start);
        add("Join a session".into(), "", Pal::Join);
        add("Change theme".into(), "", Pal::Theme);
        let q = self.palette.read(cx).text().to_lowercase();
        let words: Vec<&str> = q.split_whitespace().collect();
        v.retain(|(label, _, _)| { let l = label.to_lowercase(); words.iter().all(|w| l.contains(w)) });
        v
    }

    fn toggle_palette(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.palette_open = !self.palette_open;
        if self.palette_open {
            self.pal_sel = 0;
            self.palette.update(cx, |t, cx| t.reset_with(cx));
            let h = self.palette.focus_handle(cx);
            window.focus(&h);
        } else if self.s.is_some() {
            let h = self.prompt.focus_handle(cx);
            window.focus(&h);
        }
        cx.notify();
    }

    fn palette_key(&mut self, k: Nav, window: &mut Window, cx: &mut Context<Self>) {
        let n = self.palette_items(cx).len();
        match k {
            Nav::Up if n > 0 => self.pal_sel = (self.pal_sel + n - 1) % n,
            Nav::Down if n > 0 => self.pal_sel = (self.pal_sel + 1) % n,
            Nav::Esc => self.toggle_palette(window, cx),
            _ => {}
        }
        cx.notify();
    }

    fn run_palette(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let items = self.palette_items(cx);
        let Some((_, _, act)) = items.get(self.pal_sel.min(items.len().saturating_sub(1))).cloned() else { return };
        self.exec(act, window, cx);
    }

    fn exec(&mut self, act: Pal, window: &mut Window, cx: &mut Context<Self>) {
        self.toggle_palette(window, cx);
        match act {
            Pal::Home => self.go_home(cx),
            Pal::NewTab => self.go_home(cx),
            Pal::CloseTab => if let Some(id) = self.s.as_ref().map(|s| s.j.id.clone()) { self.close_tab(&id, cx) },
            Pal::Tab(id) => self.switch_to(&id, cx),
            Pal::Split(None) => self.toggle_split(None, cx),
            Pal::Split(id) => self.toggle_split(id, cx),
            Pal::Terminal => self.toggle_terminal(window, cx),
            Pal::Browser => self.open_browser(cx),
            Pal::Tools => self.toggle_tools(cx),
            Pal::Usage => self.toggle_usage(cx),
            Pal::Theme => self.toggle_theme_menu(cx),
            Pal::Git => self.toggle_git(window, cx),
            Pal::Find => { self.find_open = false; self.toggle_find(window, cx) }
            Pal::Stop => self.stop_run(),
            Pal::Undo => self.undo_last(cx),
            Pal::Voice => self.toggle_voice(cx),
            Pal::Attach => self.attach_files(cx),
            Pal::Folder => self.choose_folder(cx),
            Pal::Start => { self.go_home(cx); self.home_tab = "start"; }
            Pal::Join => { self.go_home(cx); self.home_tab = "join"; }
            Pal::Prompt(i) => self.use_saved(i, cx),
        }
        cx.notify();
    }

    // ---- split view ----

    fn toggle_split(&mut self, with: Option<String>, cx: &mut Context<Self>) {
        if with.is_none() && self.split.is_some() { self.split = None; return cx.notify(); }
        let pick = with.or_else(|| self.parked.first().map(|p| p.j.id.clone()));
        match pick { Some(id) if self.parked.iter().any(|p| p.j.id == id) => self.split = Some(id), _ => self.err = "Open a second session first (Cmd+T), then split.".into() }
        cx.notify();
    }

    // ---- undo and review of the agent's file changes ----

    fn keep_file(&mut self, path: String, cx: &mut Context<Self>) {
        let Some(s) = &mut self.s else { return };
        undo::accept(&s.j.id, &path);
        s.verdict.insert(path, true);
        cx.notify();
    }

    fn reject_file(&mut self, path: String, cx: &mut Context<Self>) {
        let Some(s) = &mut self.s else { return };
        if s.busy { self.err = "Wait for the agent to finish, or stop it, before rejecting changes.".into(); return cx.notify(); }
        match undo::reject(&s.j.id, &path) { Ok(()) => { s.verdict.insert(path, false); } Err(e) => self.err = e }
        cx.notify();
    }

    fn undo_last(&mut self, cx: &mut Context<Self>) {
        let Some(s) = &mut self.s else { return };
        if s.busy { self.err = "Wait for the agent to finish, or stop it, before undoing.".into(); return cx.notify(); }
        match undo::undo_last(&s.j.id) {
            Ok(files) => {
                s.lines.push(Line::Note(format!("Undid the last run: {} file{} put back", files.len(), if files.len() == 1 { "" } else { "s" })));
                for f in files { s.verdict.insert(f, false); }
            }
            Err(e) => self.err = e,
        }
        self.log.scroll_to_bottom();
        cx.notify();
    }

    // ---- git ----

    fn toggle_git(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.git_open = !self.git_open;
        if self.git_open {
            self.git_note.clear();
            self.git_refresh(cx);
            let h = self.git_msg.focus_handle(cx);
            window.focus(&h);
        } else if self.s.is_some() {
            let h = self.prompt.focus_handle(cx);
            window.focus(&h);
        }
        cx.notify();
    }

    /// Run a git job in the working folder off the UI thread and show what it says.
    fn git_job(&mut self, note: &str, job: impl FnOnce(&std::path::Path) -> Result<git::Status, String> + Send + 'static, cx: &mut Context<Self>) {
        let Some(dir) = self.folder.lock().unwrap().clone() else {
            self.git_note = "Choose a working folder first.".into();
            return cx.notify();
        };
        self.git_busy = true;
        let (tx, note) = (self.tx.clone(), note.to_string());
        self.rt.spawn(async move {
            let r = tokio::task::spawn_blocking(move || job(&dir)).await.unwrap_or_else(|e| Err(e.to_string()));
            let _ = tx.send(Msg::Git(r, note)).await;
        });
        cx.notify();
    }

    fn git_refresh(&mut self, cx: &mut Context<Self>) { self.git_job("", git::status, cx); }

    fn git_commit(&mut self, push: bool, cx: &mut Context<Self>) {
        let msg = self.git_msg.read(cx).text();
        if msg.trim().is_empty() && !(push && self.git_st.as_ref().is_some_and(|s| s.files.is_empty())) {
            self.git_note = "Write a commit message first.".into();
            return cx.notify();
        }
        let clean = self.git_st.as_ref().is_some_and(|s| s.files.is_empty());
        self.git_msg.update(cx, |t, cx| t.reset_with(cx));
        self.git_job(if push { "Committed and pushed." } else { "Committed." }, move |d| {
            if !clean { git::commit(d, &msg)?; }
            if push { git::push(d) } else { git::status(d) }
        }, cx);
    }

    fn git_push(&mut self, cx: &mut Context<Self>) { self.git_job("Pushed.", git::push, cx); }

    // ---- voice ----

    fn toggle_voice(&mut self, cx: &mut Context<Self>) {
        if let Some(h) = self.voice.take() { h.abort(); return cx.notify(); }
        self.voice_base = self.prompt.read(cx).text().trim_end().to_string();
        let (a, b) = (self.tx.clone(), self.tx.clone());
        self.voice = Some(self.rt.spawn(async move {
            voice::listen(move |t| { let _ = a.try_send(Msg::Voice(t)); }, move |r| { let _ = b.try_send(Msg::VoiceEnd(r)); }).await;
        }));
        cx.notify();
    }

    // ---- saved prompts ----

    fn save_current_prompt(&mut self, cx: &mut Context<Self>) {
        let text = self.prompt.read(cx).text().trim().to_string();
        if text.is_empty() { self.err = "Type a prompt first, then save it.".into(); return cx.notify(); }
        let name: String = text.chars().take(28).collect();
        self.saved.retain(|p| p.name != name);
        self.saved.insert(0, extras::Saved { name, text });
        extras::save_prompts(&self.saved);
        cx.notify();
    }

    fn use_saved(&mut self, i: usize, cx: &mut Context<Self>) {
        let Some(p) = self.saved.get(i).cloned() else { return };
        let clip = cx.read_from_clipboard().and_then(|c| c.text()).unwrap_or_default();
        let text = extras::fill(&p.text, &clip, &self.folder_label());
        self.prompt.update(cx, |t, cx| t.set_text(&text, cx));
        self.tools_open = false;
        cx.notify();
    }

    fn delete_saved(&mut self, i: usize, cx: &mut Context<Self>) {
        if i < self.saved.len() { self.saved.remove(i); extras::save_prompts(&self.saved); }
        cx.notify();
    }
}

// ---------- tabs, split view, find, queue, palette, git ----------

impl Root {
    /// One tab per open session, plus a button to open another and one to split the screen.
    fn tab_strip(&self, cx: &mut Context<Self>) -> Option<gpui::Div> {
        if self.tab_ids.len() < 2 { return None; }
        let active = self.s.as_ref().map(|s| s.j.id.clone());
        let mut row = div().flex().items_center().gap_1().px_5().py_1().bg(rgb(surface())).border_b_1().border_color(rgb(border())).overflow_hidden();
        for id in &self.tab_ids {
            let on = active.as_deref() == Some(id.as_str());
            let busy = self.sess_by(id).is_some_and(|s| s.busy);
            let agent = self.sess_by(id).map(|s| s.j.agent.clone()).unwrap_or_default();
            let (go, close) = (id.clone(), id.clone());
            row = row.child(div().flex().items_center().gap_2().h(px(26.)).pl_2().pr_1().rounded(px(R)).max_w(px(220.))
                .when(on, |d| d.bg(rgb(raised())).text_color(rgb(fg()))).when(!on, |d| d.text_color(rgb(muted())))
                .child(div().id(SharedString::from(format!("tab-{id}"))).flex().items_center().gap_2().min_w_0().cursor_pointer()
                    .child(logo(&agent, 13.))
                    .child(div().min_w_0().truncate().text_size(px(12.)).child(self.tab_title(id)))
                    .when(busy, |d| d.child(dot(accent())))
                    .on_click(cx.listener(move |t, _, _, cx| t.switch_to(&go, cx))))
                .child(div().id(SharedString::from(format!("tab-x-{id}"))).size(px(18.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer()
                    .hover(|s| s.bg(rgb(border()))).child(icon("x-mark", muted()))
                    .on_click(cx.listener(move |t, _, _, cx| t.close_tab(&close, cx)))));
        }
        let split_label = if self.split.is_some() { "Close split" } else { "Split view" };
        Some(row.child(quiet("tab-new", "+ New tab").on_click(cx.listener(|t, _, _, cx| t.go_home(cx))))
            .child(div().flex_1())
            .child(quiet("tab-split", split_label).on_click(cx.listener(|t, _, _, cx| t.toggle_split(None, cx)))))
    }

    /// The second session in split view: a live, read-only transcript. Click Open to work in it.
    fn split_pane(&self, cx: &mut Context<Self>) -> Option<gpui::Div> {
        let id = self.split.clone()?;
        let p = self.parked.iter().find(|p| p.j.id == id)?;
        let mut log = div().id("split-log").flex_1().min_h_0().overflow_y_scroll().px_4().py_3().flex().flex_col().gap_1().font_family(CHAT_FONT).text_size(px(12.));
        let skip = p.lines.len().saturating_sub(60);
        for l in p.lines.iter().skip(skip) {
            log = log.child(match l {
                Line::Msg { who, text, mid } => {
                    let is_agent = mid.is_none() && *who == p.j.agent;
                    div().flex().flex_col().py_1()
                        .child(div().text_size(px(11.)).font_weight(FontWeight::MEDIUM).text_color(rgb(if who == "!" { danger() } else if is_agent { accent() } else { muted() })).child(if who == "!" { "error".to_string() } else { capital(who) }))
                        .child(prose(text, &[], "", cx))
                }
                Line::Chat { who, text, .. } => div().flex().flex_col().py_1().child(div().text_size(px(11.)).text_color(rgb(muted())).child(who.clone())).child(rich(text, &[], "")),
                Line::Note(t) => div().text_size(px(11.)).text_color(rgb(faint())).child(t.clone()),
                Line::Tool(t) => div().flex().gap_2().text_color(rgb(muted())).child(div().flex_none().child(t.name.clone())).child(div().min_w_0().truncate().child(t.summary.clone())),
                Line::Files(_, f) => div().text_color(rgb(muted())).child(format!("{} file{} changed", f.len(), if f.len() == 1 { "" } else { "s" })),
            });
        }
        if p.busy { log = log.child(div().flex().items_center().gap_2().text_color(rgb(muted())).child(dot(accent())).child(format!("{} is working", capital(&p.j.agent)))); }
        let (open, close) = (id.clone(), id.clone());
        Some(div().w(px(420.)).flex_none().h_full().flex().flex_col().border_l_1().border_color(rgb(border()))
            .child(div().h(px(40.)).flex_none().px_3().flex().items_center().gap_2().border_b_1().border_color(rgb(border())).bg(rgb(surface()))
                .child(logo(&p.j.agent, 14.))
                .child(div().flex_1().min_w_0().truncate().text_size(px(13.)).font_weight(FontWeight::MEDIUM).child(self.tab_title(&id)))
                .child(quiet("split-open", "Open").on_click(cx.listener(move |t, _, _, cx| t.switch_to(&open, cx))))
                .child(div().id("split-x").size(px(22.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                    .child(icon("x-mark", muted())).on_click(cx.listener(move |t, _, _, cx| { let _ = &close; t.split = None; cx.notify(); }))))
            .child(log))
    }

    /// Search bar over the chat: how many lines match, and step through them.
    fn find_bar(&self, window: &Window, cx: &mut Context<Self>) -> Option<gpui::Div> {
        if !self.find_open { return None; }
        let n = self.find_hits(cx).len();
        let q = self.find.read(cx).text();
        let status = if q.is_empty() { String::new() } else if n == 0 { "No matches".into() } else { format!("{} of {n}", self.find_at % n + 1) };
        Some(div().flex().items_center().gap_2().px_5().py_2().border_b_1().border_color(rgb(border())).bg(rgb(surface()))
            .child(div().flex_1().child(framed(&self.find, window, cx)))
            .child(div().w(px(76.)).flex_none().text_size(px(12.)).text_color(rgb(muted())).child(status))
            .child(quiet("find-prev", "Prev").on_click(cx.listener(|t, _, _, cx| t.step_hit(false, cx))))
            .child(quiet("find-next", "Next").on_click(cx.listener(|t, _, _, cx| t.step_hit(true, cx))))
            .child(quiet("find-x", "Close").on_click(cx.listener(|t, _, w, cx| t.toggle_find(w, cx)))))
    }

    /// Prompts waiting for the agent. They start one by one as it finishes.
    fn queue_row(&self, cx: &mut Context<Self>) -> Option<gpui::Div> {
        let s = self.s.as_ref()?;
        if s.queue.is_empty() { return None; }
        let mut row = div().flex().flex_col().gap_1();
        for (i, q) in s.queue.iter().enumerate() {
            row = row.child(div().flex().items_center().gap_2().h(px(26.)).pl_2().pr_1().rounded(px(R)).bg(rgb(surface())).border_1().border_color(rgb(border())).text_size(px(12.))
                .child(div().flex_none().text_color(rgb(muted())).child(format!("Queued {}", i + 1)))
                .child(div().flex_1().min_w_0().truncate().child(q.lines().next().unwrap_or("").to_string()))
                .child(div().id(SharedString::from(format!("q-x-{i}"))).size(px(18.)).flex().items_center().justify_center().rounded(px(4.)).cursor_pointer().hover(|s| s.bg(rgb(raised())))
                    .child(icon("x-mark", muted())).on_click(cx.listener(move |t, _, _, cx| { if let Some(s) = &mut t.s { if i < s.queue.len() { s.queue.remove(i); } } cx.notify(); }))));
        }
        Some(row)
    }

    /// Cmd+K: type, pick with the arrows, Enter.
    fn palette_view(&self, window: &Window, cx: &mut Context<Self>) -> gpui::Div {
        let items = self.palette_items(cx);
        let sel = self.pal_sel.min(items.len().saturating_sub(1));
        let mut list = div().id("palette-list").max_h(px(320.)).overflow_y_scroll().flex().flex_col().p_1();
        if items.is_empty() { list = list.child(div().p_3().text_color(rgb(muted())).child("Nothing matches.")); }
        for (i, (label, hint, act)) in items.into_iter().enumerate().take(40) {
            list = list.child(div().id(SharedString::from(format!("pal-{i}"))).px_3().py(px(6.)).rounded(px(6.)).cursor_pointer().flex().items_center().gap_3()
                .when(i == sel, |d| d.bg(rgb(raised()))).hover(|s| s.bg(rgb(raised())))
                .child(div().flex_1().min_w_0().truncate().text_size(px(13.)).child(label))
                .child(div().flex_none().text_size(px(11.)).text_color(rgb(faint())).child(hint))
                .on_click(cx.listener(move |t, _, w, cx| t.exec(act.clone(), w, cx))));
        }
        div().absolute().inset_0()
            .child(div().id("palette-backdrop").absolute().inset_0().on_click(cx.listener(|t, _, w, cx| t.toggle_palette(w, cx))))
            .child(div().absolute().top(px(90.)).left_0().right_0().flex().justify_center()
                .child(div().w(px(520.)).max_w(gpui::relative(0.92)).rounded(px(R + 2.)).bg(rgb(surface())).border_1().border_color(rgb(border())).shadow_lg().occlude()
                    .child(div().p_2().child(framed(&self.palette, window, cx)))
                    .child(div().border_t_1().border_color(rgb(border())).child(list))))
    }

    /// Branch, changed files, commit and push.
    fn git_view(&self, window: &Window, cx: &mut Context<Self>) -> gpui::Div {
        let mut body = div().p_4().flex().flex_col().gap_3()
            .child(div().flex().justify_between().items_center()
                .child(div().font_weight(FontWeight::SEMIBOLD).child("Git"))
                .child(quiet("git-refresh", if self.git_busy { "Working..." } else { "Refresh" }).on_click(cx.listener(|t, _, _, cx| t.git_refresh(cx)))));
        match &self.git_st {
            None => body = body.child(div().text_color(rgb(muted())).child(if self.git_note.is_empty() { "Reading the repository..." } else { "" })),
            Some(st) => {
                let sync = match (st.upstream.is_some(), st.ahead, st.behind) {
                    (false, ..) => "no upstream yet".to_string(),
                    (_, 0, 0) => "up to date".to_string(),
                    (_, a, b) => format!("{a} ahead, {b} behind"),
                };
                body = body.child(div().flex().items_center().gap_2().child(icon("code-bracket-square", accent()))
                    .child(div().font_family(CHAT_FONT).font_weight(FontWeight::MEDIUM).child(st.branch.clone()))
                    .child(div().text_size(px(12.)).text_color(rgb(muted())).child(sync)));
                let mut files = div().id("git-files").max_h(px(180.)).overflow_y_scroll().flex().flex_col().rounded(px(R)).border_1().border_color(rgb(border()));
                if st.files.is_empty() { files = files.child(div().px_3().py_2().text_size(px(12.)).text_color(rgb(muted())).child("Nothing to commit.")); }
                for (code, path) in st.files.iter().take(200) {
                    let color = if code.contains('?') || code.contains('A') { ok() } else if code.contains('D') { danger() } else { warn() };
                    files = files.child(div().px_3().py(px(2.)).flex().gap_3().font_family(CHAT_FONT).text_size(px(12.))
                        .child(div().w(px(20.)).flex_none().text_color(rgb(color)).child(code.clone())).child(div().min_w_0().truncate().child(path.clone())));
                }
                body = body.child(files);
            }
        }
        body = body.child(framed(&self.git_msg, window, cx))
            .child(div().flex().flex_wrap().gap_2()
                .child(primary("git-commit", "Commit").on_click(cx.listener(|t, _, _, cx| t.git_commit(false, cx))))
                .child(quiet("git-commit-push", "Commit and push").on_click(cx.listener(|t, _, _, cx| t.git_commit(true, cx))))
                .child(quiet("git-push", "Push").on_click(cx.listener(|t, _, _, cx| t.git_push(cx)))));
        if !self.git_note.is_empty() {
            let bad = !self.git_note.ends_with('.') || self.git_note.starts_with("Write") || self.git_note.starts_with("Choose");
            body = body.child(div().text_size(px(12.)).text_color(rgb(if bad && !self.git_note.starts_with("Committed") && !self.git_note.starts_with("Pushed") { danger() } else { ok() })).child(self.git_note.clone()));
        }
        popover("git-backdrop", 460., body, |t, cx| { t.git_open = false; cx.notify(); }, cx)
    }
}

impl Render for Root {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        theme::set_os_dark(matches!(window.appearance(), WindowAppearance::Dark | WindowAppearance::VibrantDark));
        let page = div().size_full().relative().font_family(UI_FONT).bg(rgb(bg())).text_color(rgb(fg())).text_size(px(14.))
            .on_action(cx.listener(|t, _: &input::Palette, w, cx| t.toggle_palette(w, cx)))
            .on_action(cx.listener(|t, _: &input::FindInChat, w, cx| t.toggle_find(w, cx)))
            .on_action(cx.listener(|t, _: &input::NewTab, _, cx| t.go_home(cx)));
        let page = if self.account.is_none() { if self.welcome { page.child(self.welcome(window, cx)) } else { page.child(self.sign_in(window, cx)) } } else if self.s.is_some() { page.child(self.session(window, cx)) } else { page.child(self.home(window, cx)) };
        let usage = if self.usage_open { self.s.as_ref().map(|s| usage_panel(self, s, window, cx)) } else { None };
        let tools = if self.tools_open && self.s.is_some() { Some(self.tools_panel(window, cx)) } else { None };
        let model_menu = self.model_menu.clone().map(|a| model_menu(self, &a, cx));
        let controls = self.controls_menu.clone().map(|a| controls_menu(self, &a, window, cx));
        let git = (self.git_open && self.s.is_some()).then(|| self.git_view(window, cx));
        let palette = self.palette_open.then(|| self.palette_view(window, cx));
        page.children(model_menu).children(controls).children(self.update_pill(cx)).when(self.theme_menu, |p| p.child(theme_menu(cx))).when(self.share_menu && self.s.is_some(), |p| p.child(share_menu(self, cx))).children(usage).children(tools).children(git).children(palette)
    }
}

fn main() {
    // Windows has no HOME; the rest of the app reads it, so mirror USERPROFILE (nothing else is running yet).
    if cfg!(windows) && std::env::var_os("HOME").is_none() { if let Some(p) = std::env::var_os("USERPROFILE") { unsafe { std::env::set_var("HOME", p) } } }
    let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
    let handle = rt.handle().clone();
    let (tx, rx) = async_channel::unbounded::<Msg>();
    let app = Application::new().with_assets(Icons);
    let utx = tx.clone();
    for a in std::env::args().skip(1).filter(|a| a.starts_with("manybots://")) { let _ = tx.send_blocking(Msg::Url(a)); }
    app.on_open_urls(move |urls| { for u in urls { let _ = utx.send_blocking(Msg::Url(u)); } });
    app.run(move |cx: &mut App| {
        // DM Sans ships inside the binary so the UI looks the same on every machine.
        let _ = cx.text_system().add_fonts(vec![
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/BricolageGrotesque-SemiBold.ttf").as_slice()),
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/BricolageGrotesque-Bold.ttf").as_slice()),
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/DMSans-Regular.ttf").as_slice()),
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/DMSans-Medium.ttf").as_slice()),
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/DMSans-SemiBold.ttf").as_slice()),
            std::borrow::Cow::Borrowed(include_bytes!("../assets/fonts/DMSans-Bold.ttf").as_slice()),
        ]);
        theme::load();
        input::bind_keys(cx);
        let bounds = Bounds::centered(None, size(px(1080.), px(720.)), cx);
        cx.open_window(WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                window_min_size: Some(size(px(420.), px(480.))),
                titlebar: Some(TitlebarOptions { title: Some("manybots".into()), appears_transparent: cfg!(target_os = "macos"), traffic_light_position: Some(point(px(18.), px(18.))) }),
                ..Default::default()
            },
            move |window, cx| cx.new(|cx| Root::new(handle, tx, rx, window, cx))).unwrap();
        cx.activate(true);
    });
    drop(rt);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_is_attributed_to_whoever_prompted() {
        let mut st = Stats::default();
        let run = |input, cost| Usage { input, cached: 10, output: 5, cost, ..Default::default() };
        st.last_who = "Bob".into();
        st.add(&run(100, Some(0.5)));
        st.last_who = "Owner".into();
        st.add(&run(40, Some(0.25)));
        st.last_who = "Bob".into();
        st.add(&run(60, None));
        assert_eq!((st.runs, st.input, st.cached, st.output), (3, 200, 30, 15));
        assert!(st.has_cost && (st.cost - 0.75).abs() < 1e-9);
        let bob = &st.by_person.iter().find(|(n, _)| n == "Bob").unwrap().1;
        assert_eq!((bob.runs, bob.tokens), (2, 170));
        assert_eq!(fmt_tokens(12_400), "12.4k");
        assert_eq!(fmt_span(3 * 3600 + 12 * 60), "3h 12m");
    }

    #[test]
    fn mentions_only_match_known_people() {
        let known = vec!["BobSmith".to_string(), "claude".to_string()];
        let m = mentions("hey @bobsmith, ask @claude and @nobody (@BobSmith.)", &known);
        let names: Vec<&str> = m.iter().map(|(_, k)| k.as_str()).collect();
        assert_eq!(names, ["BobSmith", "claude", "BobSmith"]);
        assert_eq!(&"hey @bobsmith, ask".to_string()[m[0].0.clone()], "@bobsmith");
        assert_eq!(tag("Bob Smith"), "BobSmith");
    }
}
