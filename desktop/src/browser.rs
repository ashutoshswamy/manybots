//! The inbuilt browser: its own window, a toolbar drawn here, and the system web view (WKWebView) laid over the rest.
use crate::input::{Submit, TextInput};
use crate::theme::*;
use gpui::{div, prelude::*, px, rgb, Context, Entity, IntoElement, Render, SharedString, Window};
use serde::{Deserialize, Serialize};
use wry::{dpi, Rect, WebView, WebViewBuilder};

pub const TOOLBAR: f32 = 48.;
const TABS: f32 = 34.;
const MARKS: f32 = 30.;
const TOP: f32 = TOOLBAR + TABS + MARKS; // the system web view starts below the three bars drawn here
const HOME: &str = "https://duckduckgo.com";

enum Ev { Url(String), Title(String), Open(String) }

struct Tab { id: u32, web: Option<WebView>, url: String, title: String }

#[derive(Serialize, Deserialize, Clone)]
struct Mark { title: String, url: String }

pub struct BrowserView {
    tabs: Vec<Tab>,
    cur: usize,
    next_id: u32,
    marks: Vec<Mark>,
    addr: Entity<TextInput>,
    size: (f32, f32),
    err: String,
    note: String,
    ev: async_channel::Sender<(u32, Ev)>,
    root: async_channel::Sender<crate::Msg>, // finished pages and screenshots go to the chat as attachments
}

fn bounds(w: f32, h: f32) -> Rect {
    Rect {
        position: dpi::LogicalPosition::new(0.0, TOP as f64).into(),
        size: dpi::LogicalSize::new(w.max(1.0) as f64, (h - TOP).max(1.0) as f64).into(),
    }
}

fn marks_file() -> std::path::PathBuf { crate::history::dir().join("bookmarks.json") }

/// What was typed becomes a page: a full address as it is, a bare host with https, anything else a search.
pub fn address(input: &str) -> String {
    let t = input.trim();
    if t.contains("://") { return t.to_string(); }
    let host = t.split(['/', '?', '#']).next().unwrap_or("");
    if !t.contains(' ') && (host.contains('.') || host.starts_with("localhost")) {
        let scheme = if host.starts_with("localhost") || host.starts_with("127.") { "http" } else { "https" };
        return format!("{scheme}://{t}");
    }
    format!("https://duckduckgo.com/?q={}", t.replace('%', "%25").replace('&', "%26").replace('#', "%23").replace('+', "%2B").replace(' ', "+"))
}

impl BrowserView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>, root: async_channel::Sender<crate::Msg>) -> Self {
        let addr = cx.new(|cx| TextInput::new(cx, "Search or enter an address"));
        let (ev, rx) = async_channel::unbounded::<(u32, Ev)>();
        let vp = window.viewport_size();
        let marks = std::fs::read_to_string(marks_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let mut me = Self { tabs: vec![], cur: 0, next_id: 0, marks, addr: addr.clone(), size: (f32::from(vp.width), f32::from(vp.height)), err: String::new(), note: String::new(), ev, root };
        me.open_tab(window, HOME);
        cx.subscribe(&addr, |this, _, _: &Submit, cx| this.go(cx)).detach();
        // keep tabs and the address bar in step with where the pages actually are
        cx.spawn_in(window, async move |this, cx| {
            while let Ok((id, e)) = rx.recv().await {
                if this.update_in(cx, |t, window, cx| t.on_event(id, e, window, cx)).is_err() { break; }
            }
        }).detach();
        me
    }

    fn open_tab(&mut self, window: &Window, url: &str) {
        let id = self.next_id;
        self.next_id += 1;
        let (u, t, n) = (self.ev.clone(), self.ev.clone(), self.ev.clone());
        let built = WebViewBuilder::new().with_url(url).with_bounds(bounds(self.size.0, self.size.1))
            .with_navigation_handler(move |url| { let _ = u.try_send((id, Ev::Url(url))); true })
            .with_document_title_changed_handler(move |title| { let _ = t.try_send((id, Ev::Title(title))); })
            .with_new_window_req_handler(move |url, _| { let _ = n.try_send((id, Ev::Open(url))); wry::NewWindowResponse::Deny })
            .build_as_child(window);
        let web = match built { Ok(v) => Some(v), Err(e) => { self.err = format!("Could not start the web view: {e}"); None } };
        self.tabs.push(Tab { id, web, url: url.to_string(), title: String::new() });
        self.select(self.tabs.len() - 1);
    }

    fn select(&mut self, i: usize) {
        self.cur = i;
        for (j, t) in self.tabs.iter().enumerate() { if let Some(w) = &t.web { let _ = w.set_visible(j == i); } }
    }

    fn show_url(&mut self, cx: &mut Context<Self>) {
        let u = self.tabs[self.cur].url.clone();
        self.addr.update(cx, |a, cx| a.set_text(&u, cx));
    }

    fn on_event(&mut self, id: u32, e: Ev, window: &mut Window, cx: &mut Context<Self>) {
        if let Ev::Open(u) = e { self.open_tab(window, &u); self.show_url(cx); return cx.notify(); }
        let Some(i) = self.tabs.iter().position(|t| t.id == id) else { return };
        match e {
            Ev::Url(u) => { self.tabs[i].url = u; self.note.clear(); if i == self.cur { self.show_url(cx); } }
            Ev::Title(t) => self.tabs[i].title = t,
            Ev::Open(_) => {}
        }
        cx.notify();
    }

    fn close_tab(&mut self, i: usize, window: &Window, cx: &mut Context<Self>) {
        if i >= self.tabs.len() { return; }
        self.tabs.remove(i);
        if self.tabs.is_empty() { self.open_tab(window, HOME); } else { let cur = if i < self.cur { self.cur - 1 } else { self.cur };
            self.select(cur.min(self.tabs.len() - 1)); }
        self.show_url(cx);
        cx.notify();
    }

    /// Show this address, as if it had been typed in the bar.
    pub fn navigate(&mut self, url: &str, cx: &mut Context<Self>) {
        self.addr.update(cx, |a, cx| a.set_text(url, cx));
        self.go(cx);
    }

    fn go(&mut self, cx: &mut Context<Self>) {
        let url = address(&self.addr.read(cx).text());
        if let Some(w) = &self.tabs[self.cur].web { let _ = w.load_url(&url); }
    }

    fn script(&self, js: &str) { if let Some(w) = &self.tabs[self.cur].web { let _ = w.evaluate_script(js); } }

    fn save_marks(&self) {
        if let Ok(t) = serde_json::to_string_pretty(&self.marks) { let _ = std::fs::write(marks_file(), t); }
    }

    fn marked(&self) -> bool { self.marks.iter().any(|m| m.url == self.tabs[self.cur].url) }

    fn toggle_mark(&mut self, cx: &mut Context<Self>) {
        let t = &self.tabs[self.cur];
        if let Some(i) = self.marks.iter().position(|m| m.url == t.url) { self.marks.remove(i); }
        else if t.url.contains("://") { self.marks.push(Mark { title: if t.title.is_empty() { t.url.clone() } else { t.title.clone() }, url: t.url.clone() }); }
        self.save_marks();
        cx.notify();
    }

    fn scratch(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join("manybots").join("browser");
        let _ = std::fs::create_dir_all(&d);
        let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        d.join(format!("{name}-{ts}"))
    }

    /// The page's address, title and visible text become a file the agent can read, attached to the next message.
    fn send_page(&mut self) {
        let Some(w) = &self.tabs[self.cur].web else { return };
        let root = self.root.clone();
        let sent = w.evaluate_script_with_callback("({u: location.href, t: document.title, b: (document.body ? document.body.innerText : '').slice(0, 60000)})", move |r| {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&r) else { return };
            let f = |k: &str| v[k].as_str().unwrap_or("").to_string();
            let path = Self::scratch("page").with_extension("md");
            if std::fs::write(&path, format!("# {}\n\n{}\n\n{}\n", f("t"), f("u"), f("b"))).is_ok() { let _ = root.send_blocking(crate::Msg::Attach(path)); }
        });
        self.note = if sent.is_ok() { "Page attached to your next message".into() } else { "Could not read this page".into() };
    }

    /// Needs the Screen Recording permission, which macOS asks for the first time.
    fn send_screenshot(&mut self, window: &Window) {
        let b = window.bounds();
        let region = format!("{},{},{},{}", f32::from(b.origin.x), f32::from(b.origin.y) + TOP, f32::from(b.size.width), f32::from(b.size.height) - TOP);
        let (path, root) = (Self::scratch("screenshot").with_extension("png"), self.root.clone());
        std::thread::spawn(move || {
            let ok = std::process::Command::new("screencapture").args(["-x", "-R", &region]).arg(&path).status().is_ok_and(|s| s.success());
            let _ = root.send_blocking(if ok && path.exists() { crate::Msg::Attach(path) } else { crate::Msg::Err("Could not take a screenshot. Allow Screen Recording for manybots in System Settings.".into()) });
        });
        self.note = "Screenshot attached to your next message".into();
    }
}

impl Render for BrowserView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let vp = window.viewport_size();
        let (w, h) = (f32::from(vp.width), f32::from(vp.height));
        if (w, h) != self.size {
            self.size = (w, h);
            for t in &self.tabs { if let Some(web) = &t.web { let _ = web.set_bounds(bounds(w, h)); } }
        }
        let nav = |id: &'static str, cx: &mut Context<Self>, js: &'static str| crate::quiet(id, "").w(px(34.)).justify_center().on_click(cx.listener(move |t, _, _, _| t.script(js)));
        let toolbar = div().h(px(TOOLBAR)).flex_none().pl(px(84.)).pr_4().flex().items_center().gap_2().bg(rgb(surface())).border_b_1().border_color(rgb(border()))
            .window_control_area(gpui::WindowControlArea::Drag)
            .child(nav("browser-back", cx, "history.back()"))
            .child(nav("browser-fwd", cx, "history.forward()"))
            .child(nav("browser-reload", cx, "location.reload()"))
            .child(div().flex_1().child(crate::framed(&self.addr, window, cx)))
            .child(crate::quiet("browser-star", if self.marked() { "★" } else { "☆" }).on_click(cx.listener(|t, _, _, cx| t.toggle_mark(cx))))
            .child(crate::quiet("browser-send-page", "Send page").on_click(cx.listener(|t, _, _, cx| { t.send_page(); cx.notify(); })))
            .child(crate::quiet("browser-send-shot", "Screenshot").on_click(cx.listener(|t, _, w, cx| { t.send_screenshot(w); cx.notify(); })));
        let mut strip = div().h(px(TABS)).flex_none().px_2().flex().items_center().gap_1().bg(rgb(surface())).border_b_1().border_color(rgb(border())).text_size(px(12.));
        for (i, t) in self.tabs.iter().enumerate() {
            let on = i == self.cur;
            let title = if !t.title.is_empty() { t.title.clone() } else { t.url.clone() };
            strip = strip.child(div().id(SharedString::from(format!("btab-{i}"))).h(px(26.)).w(px(170.)).pl_2().pr_1().flex().items_center().gap_1().rounded(px(6.)).cursor_pointer()
                .text_color(rgb(if on { fg() } else { muted() })).when(on, |d| d.bg(rgb(raised())))
                .child(div().flex_1().min_w_0().truncate().child(title))
                .on_click(cx.listener(move |t, _, _, cx| { t.select(i); t.show_url(cx); cx.notify(); }))
                .child(div().id(SharedString::from(format!("btab-x-{i}"))).size(px(18.)).flex().items_center().justify_center().rounded(px(4.)).hover(|s| s.bg(rgb(border()))).child("×")
                    .on_click(cx.listener(move |t, _, w, cx| { cx.stop_propagation(); t.close_tab(i, w, cx); }))));
        }
        strip = strip.child(div().id("btab-new").size(px(26.)).flex().items_center().justify_center().rounded(px(6.)).cursor_pointer().text_color(rgb(muted())).hover(|s| s.bg(rgb(raised()))).child("+")
            .on_click(cx.listener(|t, _, w, cx| { t.open_tab(w, HOME); t.show_url(cx); cx.notify(); })));
        let mut bar = div().h(px(MARKS)).flex_none().px_3().flex().items_center().gap_2().bg(rgb(surface())).border_b_1().border_color(rgb(border())).text_size(px(12.)).overflow_hidden();
        if self.marks.is_empty() { bar = bar.child(div().text_color(rgb(faint())).child("Star a page to keep it here")); }
        for (i, m) in self.marks.iter().enumerate() {
            let url = m.url.clone();
            bar = bar.child(div().id(SharedString::from(format!("mark-{i}"))).h(px(22.)).px_2().max_w(px(150.)).flex_none().flex().items_center().rounded(px(4.)).cursor_pointer().truncate()
                .text_color(rgb(muted())).hover(|s| s.bg(rgb(raised())).text_color(rgb(fg()))).child(m.title.clone())
                .on_click(cx.listener(move |t, _, _, _| { if let Some(w) = &t.tabs[t.cur].web { let _ = w.load_url(&url); } })));
        }
        bar = bar.child(div().flex_1()).child(div().flex_none().text_color(rgb(accent())).child(self.note.clone()));
        div().size_full().bg(rgb(bg())).text_color(rgb(fg())).font_family(UI_FONT).text_size(px(14.)).flex().flex_col()
            .child(toolbar).child(strip).child(bar)
            .child(div().flex_1().flex().items_center().justify_center().text_color(rgb(muted())).child(self.err.clone()))
    }
}

#[cfg(test)]
mod tests {
    use super::address;

    #[test]
    fn typed_text_becomes_a_page_or_a_search() {
        assert_eq!(address("https://example.com/a"), "https://example.com/a");
        assert_eq!(address("example.com/docs"), "https://example.com/docs");
        assert_eq!(address("localhost:3000"), "http://localhost:3000");
        assert_eq!(address("rust gpui"), "https://duckduckgo.com/?q=rust+gpui");
        assert_eq!(address("a&b"), "https://duckduckgo.com/?q=a%26b");
    }
}
