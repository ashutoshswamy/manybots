use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Deserialize, Clone, Debug)]
pub struct Joined {
    pub id: String,
    pub mid: String,
    pub role: String,
    pub agent: String,
    pub mode: String,
    pub token: String,
}

#[derive(Deserialize, serde::Serialize, Clone, Debug, PartialEq)]
pub struct FileChange {
    pub path: String,
    pub kind: String, // created | modified | deleted
    /// The change as "+ ", "- " and "  " lines. Empty for binary or very large files.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub diff: String,
}

#[derive(Deserialize, serde::Serialize, Clone, Debug, Default, PartialEq)]
pub struct Limit {
    pub name: String,
    pub pct: f64,    // 0..100
    pub resets: u64, // unix seconds
}

/// What one agent run cost. Cost is only known for claude; limits only when the plan reports them.
#[derive(Deserialize, serde::Serialize, Clone, Debug, Default, PartialEq)]
pub struct Usage {
    pub input: u64,
    pub cached: u64,
    pub output: u64,
    pub cost: Option<f64>,
    pub ms: Option<u64>,
    pub model: Option<String>,
    #[serde(default)]
    pub limits: Vec<Limit>,
    /// Tokens the conversation occupies after this run, and the size of the context window, when known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ctx: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ctx_max: Option<u64>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct Ev {
    #[serde(rename = "type")]
    pub kind: String,
    pub who: Option<String>,
    pub text: Option<String>,
    pub mid: Option<String>,
    pub image: Option<String>,
    pub runner: Option<String>,
    pub target: Option<String>,
    pub id: Option<String>,
    pub name: Option<String>,
    pub status: Option<String>,
    pub detail: Option<String>,
    pub files: Option<Vec<FileChange>>,
    pub usage: Option<Usage>,
    pub catalog: Option<CatalogEv>,
    pub ts: Option<u64>,
}

/// The catalog as it travels in an event: the lists plus the owner's access level.
#[derive(Deserialize, Clone, Debug, Default)]
pub struct CatalogEv {
    #[serde(flatten)]
    pub catalog: crate::commands::Catalog,
    pub access: String,
}

/// A tool call as shown in the chat. Updated in place when its result arrives.
#[derive(Clone, Debug, Default)]
pub struct Tool {
    pub id: String,
    pub name: String,
    pub summary: String,
    pub status: String, // running | ok | error
    pub detail: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Cursor {
    pub file: String,
    pub card: String,
    pub row: usize,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct Presence {
    pub mid: String,
    pub name: String,
    pub role: String,
    pub typing: bool,
    pub willing: bool,
    pub cursor: Option<Cursor>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq)]
pub struct Room {
    pub watchers: usize,
    pub busy: bool,
    pub runner: String,
    pub members: Vec<Presence>,
}

#[derive(Clone)]
pub struct Api {
    pub base: String,
    pub sid: String,
    token: String,
    run_id: Option<String>,
    http: reqwest::Client,
}

async fn parse<T: serde::de::DeserializeOwned>(r: reqwest::Response) -> Result<T, String> {
    if r.status().is_success() {
        r.json().await.map_err(|e| e.to_string())
    } else {
        Err(r.text().await.unwrap_or_default())
    }
}

fn base(s: &str) -> String {
    s.trim().trim_end_matches('/').to_string()
}

pub async fn create(server: &str, user_token: &str, agent: &str, mode: &str) -> Result<Joined, String> {
    let r = reqwest::Client::new()
        .post(format!("{}/api/sessions", base(server))).bearer_auth(user_token)
        .json(&serde_json::json!({ "agent": agent, "mode": mode }))
        .send().await.map_err(|e| e.to_string())?;
    parse(r).await
}

/// Accepts manybots://join/<token>, an http link ending in the token, or the bare token.
pub fn token_of(link: &str) -> String {
    let l = link.trim();
    l.rsplit('/').next().unwrap_or(l).to_string()
}

pub async fn join(server: &str, user_token: &str, link: &str, name: &str) -> Result<Joined, String> {
    let r = reqwest::Client::new()
        .post(format!("{}/api/join", base(server))).bearer_auth(user_token)
        .json(&serde_json::json!({ "token": token_of(link), "name": name }))
        .send().await.map_err(|e| e.to_string())?;
    parse(r).await
}

impl Api {
    pub fn new(server: &str, j: &Joined) -> Self {
        Self { base: base(server), sid: j.id.clone(), token: j.token.clone(), run_id: None, http: reqwest::Client::new() }
    }

    async fn post(&self, path: &str, mut body: serde_json::Value) -> Result<reqwest::Response, String> {
        if path == "run" { body["runId"] = serde_json::json!(self.run_id); }
        let r = self.http
            .post(format!("{}/api/sessions/{}/{}", self.base, self.sid, path))
            .bearer_auth(&self.token).timeout(Duration::from_secs(12)).json(&body).send().await.map_err(|e| e.to_string())?;
        if r.status().is_success() { Ok(r) } else { Err(r.text().await.unwrap_or_default()) }
    }

    pub async fn invite(&self, role: &str, minutes: u32) -> Result<String, String> {
        #[derive(Deserialize)]
        struct T { token: String }
        let t: T = parse(self.post("invites", serde_json::json!({ "role": role, "minutes": minutes })).await?).await?;
        Ok(format!("manybots://join/{}", t.token))
    }

    pub async fn share(&self, minutes: u32) -> Result<String, String> {
        #[derive(Deserialize)]
        struct T { token: String }
        let t: T = parse(self.post("share", serde_json::json!({ "minutes": minutes })).await?).await?;
        Ok(format!("{}/watch/{}", self.base, t.token))
    }

    /// Offer this session's guests a place in the new session `to`. Each guest's app gets a one-person invite.
    pub async fn carry(&self, to: &str) -> Result<(), String> {
        self.post("carry", serde_json::json!({ "to": to })).await.map(|_| ())
    }

    pub async fn revoke_share(&self) -> Result<(), String> {
        let r = self.http.delete(format!("{}/api/sessions/{}/share", self.base, self.sid))
            .bearer_auth(&self.token).timeout(Duration::from_secs(12)).send().await.map_err(|e| e.to_string())?;
        if r.status().is_success() { Ok(()) } else { Err(r.text().await.unwrap_or_default()) }
    }

    pub async fn control(&self, action: &str, mid: &str, id: &str) -> Result<(), String> {
        self.post("control", serde_json::json!({ "action": action, "mid": mid, "id": id })).await.map(|_| ())
    }

    pub async fn presence(&self, typing: bool, willing: bool, cursor: Option<Cursor>) -> Result<Room, String> {
        parse(self.post("presence", serde_json::json!({ "typing": typing, "willing": willing, "cursor": cursor })).await?).await
    }

    pub async fn claim(&self, id: &str) -> Result<Self, String> {
        let job = Self { run_id: Some(id.to_string()), ..self.clone() };
        job.run("claim", "").await?;
        Ok(job)
    }

    pub async fn send(&self, text: &str, chat: bool) -> Result<(), String> {
        self.post("messages", serde_json::json!({ "text": text, "chat": chat })).await.map(|_| ())
    }

    pub async fn tool(&self, t: &Tool) -> Result<(), String> {
        self.post("run", serde_json::json!({ "kind": "tool", "id": t.id, "name": t.name, "text": t.summary, "status": t.status, "detail": t.detail })).await.map(|_| ())
    }

    pub async fn usage(&self, u: &Usage) -> Result<(), String> {
        self.post("run", serde_json::json!({ "kind": "usage", "usage": u })).await.map(|_| ())
    }

    pub async fn files(&self, files: &[FileChange]) -> Result<(), String> {
        self.post("run", serde_json::json!({ "kind": "files", "files": files })).await.map(|_| ())
    }

    pub async fn publish_catalog(&self, c: &crate::commands::Catalog, access: &str) -> Result<(), String> {
        self.post("commands", serde_json::json!({ "catalog": c, "access": access })).await.map(|_| ())
    }

    pub async fn run(&self, kind: &str, text: &str) -> Result<(), String> {
        self.post("run", serde_json::json!({ "kind": kind, "text": text })).await.map(|_| ())
    }

    /// SSE stream with resume via Last-Event-ID; reconnects until `tx` closes.
    pub async fn events(&self, tx: async_channel::Sender<Ev>) {
        let mut last = 0u64;
        loop {
            let req = self.http
                .get(format!("{}/api/sessions/{}/events", self.base, self.sid))
                .bearer_auth(&self.token).header("Last-Event-ID", last.to_string());
            if let Ok(r) = req.send().await {
                if matches!(r.status().as_u16(), 401 | 404 | 410) {
                    let _ = tx.send(Ev { kind: "gone".into(), ..Default::default() }).await;
                    return;
                }
                let mut buf = Vec::new();
                let mut archived = false;
                let mut body = r.bytes_stream();
                while let Some(Ok(chunk)) = body.next().await {
                    buf.extend_from_slice(&chunk);
                    while let Some(i) = buf.windows(2).position(|b| b == b"\n\n") {
                        let block: Vec<_> = buf.drain(..i + 2).collect();
                        let block = String::from_utf8_lossy(&block);
                        let (mut id, mut data) = (None, String::new());
                        for l in block.lines() {
                            if let Some(v) = l.strip_prefix("id:") { id = v.trim().parse().ok(); }
                            if let Some(v) = l.strip_prefix("data:") { data.push_str(v.trim_start()); }
                        }
                        if let Ok(ev) = serde_json::from_str::<Ev>(&data) {
                            if let Some(id) = id { last = id; }
                            if ev.kind == "archive" { archived = true; }
                            if tx.send(ev).await.is_err() { return; }
                        }
                    }
                }
                if archived { return; }
            }
            if tx.is_closed() { return; }
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    }
}
