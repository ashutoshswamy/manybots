use crate::{agent::{self, Access, Out}, api::{Api, Ev, FileChange, Joined}, usage};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;
use tokio::sync::Mutex;

/// The folder the agent works in on this machine. None = a throwaway per-session folder.
pub type Folder = Arc<StdMutex<Option<PathBuf>>>;
/// How much the agent may do on this machine. Shared with the UI so changes apply to the next prompt.
pub type AccessCell = Arc<StdMutex<Access>>;

const TEXT_FILE_MAX: u64 = 64 * 1024;
const TEXT_TOTAL_MAX: usize = 8 * 1024 * 1024;

/// What the small text files in the folder say right now, so what the agent changes can be shown as a diff.
pub fn snapshot_text(dir: &Path) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut total = 0;
    for (rel, (_, len)) in snapshot(dir) {
        if len > TEXT_FILE_MAX || total + len as usize > TEXT_TOTAL_MAX { continue; }
        if let Ok(t) = std::fs::read_to_string(dir.join(&rel)) { total += t.len(); out.insert(rel, t); }
    }
    out
}

const SKIP: [&str; 8] = ["node_modules", "target", "dist", "build", "__pycache__", "venv", "out", "coverage"];

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut HashMap<String, (u64, u64)>) {
    if depth > 12 || out.len() > 20_000 { return; }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let (p, name) = (e.path(), e.file_name().to_string_lossy().to_string());
        let Ok(md) = e.metadata() else { continue };
        if md.is_dir() {
            if !name.starts_with('.') && !SKIP.contains(&name.as_str()) { walk(root, &p, depth + 1, out); }
        } else if md.is_file() {
            let ms = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
            out.insert(p.strip_prefix(root).unwrap_or(&p).display().to_string(), (ms, md.len()));
        }
    }
}

pub fn snapshot(dir: &Path) -> HashMap<String, (u64, u64)> {
    let mut m = HashMap::new();
    walk(dir, dir, 0, &mut m);
    m
}

/// Files that differ between two snapshots. Works for any agent, however it edits (tool, shell, patch).
pub fn diff(before: &HashMap<String, (u64, u64)>, after: &HashMap<String, (u64, u64)>) -> Vec<FileChange> {
    let mut v: Vec<FileChange> = after.iter().filter_map(|(p, a)| match before.get(p) {
        None => Some(FileChange { path: p.clone(), kind: "created".into(), diff: String::new() }),
        Some(b) if b != a => Some(FileChange { path: p.clone(), kind: "modified".into(), diff: String::new() }),
        _ => None,
    }).chain(before.keys().filter(|p| !after.contains_key(*p)).map(|p| FileChange { path: p.clone(), kind: "deleted".into(), diff: String::new() })).collect();
    v.sort_by(|a, b| a.path.cmp(&b.path));
    v.truncate(200);
    v
}

fn stops() -> &'static StdMutex<HashMap<String, Arc<tokio::sync::Notify>>> {
    static S: std::sync::OnceLock<StdMutex<HashMap<String, Arc<tokio::sync::Notify>>>> = std::sync::OnceLock::new();
    S.get_or_init(Default::default)
}

/// Cuts off the prompt now running for this session on this machine. The agent process is killed.
pub fn stop(sid: &str) { if let Some(n) = stops().lock().unwrap().get(sid) { n.notify_one(); } }

/// Runs a prompt on this machine and streams the output back to the relay.
/// Prose is batched; tool calls go out immediately so the chat shows them as they happen.
pub async fn run_job(api: Api, agent_name: String, prompt: String, aid: Arc<Mutex<Option<String>>>, folder: Folder, access: AccessCell) {
    let chosen = folder.lock().unwrap().clone();
    let cwd = match chosen {
        Some(f) => f,
        None => match agent::workdir(&api.sid) { Ok(d) => d, Err(e) => { let _ = api.run("error", &e.to_string()).await; return; } },
    };
    let c2 = cwd.clone();
    let (before, before_text) = tokio::task::spawn_blocking(move || (snapshot(&c2), snapshot_text(&c2))).await.unwrap_or_default();

    let level = *access.lock().unwrap();
    let (tx, rx) = async_channel::unbounded::<Out>();
    let (a2, id, c3) = (agent_name.clone(), aid.clone(), cwd.clone());
    let job = tokio::spawn(async move {
        let mut state = id.lock().await;
        agent::run(&a2, c3, &prompt, level, &mut state, tx).await
    });

    let halt = Arc::new(tokio::sync::Notify::new());
    stops().lock().unwrap().insert(api.sid.clone(), halt.clone());
    let mut heartbeat = tokio::time::interval(Duration::from_secs(15));
    heartbeat.tick().await;
    let mut stopped = false;
    let mut buf = String::new();
    let flush = |buf: &mut String| { let t = std::mem::take(buf); let api = api.clone(); async move { if !t.is_empty() { let _ = api.run("chunk", &t).await; } } };
    loop {
        tokio::select! {
            _ = heartbeat.tick() => {
                if api.run("heartbeat", "").await.is_err() { job.abort(); stopped = true; break; }
            }
            _ = halt.notified() => { job.abort(); stopped = true; break; }
            got = tokio::time::timeout(Duration::from_millis(120), rx.recv()) => match got {
                Ok(Ok(Out::Text(t))) => buf.push_str(&t),
                Ok(Ok(Out::Tool(t))) => { flush(&mut buf).await; let _ = api.tool(&t).await; }
                Ok(Ok(Out::Usage(u))) => { flush(&mut buf).await; usage::record(&agent_name, &u); let _ = api.usage(&u).await; }
                Ok(Err(_)) => break,
                Err(_) => flush(&mut buf).await,
            }
        }
    }
    flush(&mut buf).await;
    stops().lock().unwrap().remove(&api.sid);

    let result = if stopped {
        let _ = job.await; // dropping the agent task kills its process
        let _ = api.run("chunk", "\n*Stopped.*\n").await;
        Ok(())
    } else { job.await.map_err(|e| e.to_string()).and_then(|r| r) };
    let cwd2 = cwd.clone();
    let after = tokio::task::spawn_blocking(move || snapshot(&cwd)).await.unwrap_or_default();
    let mut changes = diff(&before, &after);
    for c in changes.iter_mut().take(12) { // the chat card shows twelve files
        let now = std::fs::read_to_string(cwd2.join(&c.path)).ok().filter(|t| t.len() as u64 <= TEXT_FILE_MAX);
        c.diff = match (c.kind.as_str(), before_text.get(&c.path), now) {
            ("created", _, Some(n)) => crate::difftext::whole(&n, true),
            ("deleted", Some(b), _) => crate::difftext::whole(b, false),
            ("modified", Some(b), Some(n)) => crate::difftext::unified(b, &n),
            _ => String::new(),
        };
    }
    crate::undo::record(&api.sid, &cwd2, &changes, &before_text);
    if !changes.is_empty() { let _ = api.files(&changes).await; }
    match result {
        Ok(()) => { let _ = api.run("done", "").await; }
        Err(e) => { let _ = api.run("error", &e).await; }
    }
}

/// Forwards relay events to the UI and claims each addressed run at most once.
pub async fn session_loop(api: Api, j: Joined, ui: async_channel::Sender<Ev>, folder: Folder, access: AccessCell, willing: Arc<std::sync::atomic::AtomicBool>) {
    let (tx, rx) = async_channel::unbounded::<Ev>();
    let aid = Arc::new(Mutex::new(None));
    let reader = api.events(tx);
    let consume = async {
        while let Ok(ev) = rx.recv().await {
            let can_run = j.role == "owner" || (j.role == "editor" && (j.mode == "local" || willing.load(std::sync::atomic::Ordering::Relaxed)));
            if can_run && ev.kind == "user" && ev.target.as_deref() == Some(&j.mid)
                && let Some(id) = &ev.id
                && let Ok(job) = api.claim(id).await
            {
                tokio::spawn(run_job(job, j.agent.clone(), ev.text.clone().unwrap_or_default(), aid.clone(), folder.clone(), access.clone()));
            }
            if ui.send(ev).await.is_err() { return; }
        }
    };
    tokio::join!(reader, consume);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{api, commands};

    /// Test accounts. Mint them with `node --env-file=.env.local scripts/mint-token.ts <uid> <name>`.
    fn tok(who: &str) -> String { std::env::var(format!("MANYBOTS_TEST_TOKEN_{who}")).unwrap_or_else(|_| panic!("set MANYBOTS_TEST_TOKEN_{who}")) }

    // Needs the relay running (MANYBOTS_SERVER, default localhost:3000) and the CLIs logged in.
    async fn flow(agent: &str, mode: &str) -> String {
        let server = std::env::var("MANYBOTS_SERVER").unwrap_or("http://localhost:3000".into());
        let owner = api::create(&server, &tok("OWNER"), agent, mode).await.unwrap();
        let oapi = Api::new(&server, &owner);
        let invite = oapi.invite("editor", 5).await.unwrap();
        let guest = api::join(&server, &tok("GUEST"), &invite, "bob").await.unwrap();
        let gapi = Api::new(&server, &guest);

        let (otx, orx) = async_channel::unbounded();
        let (gtx, grx) = async_channel::unbounded();
        tokio::spawn(session_loop(oapi.clone(), owner.clone(), otx, Folder::default(), AccessCell::default(), Default::default()));
        tokio::spawn(session_loop(gapi.clone(), guest.clone(), gtx, Folder::default(), AccessCell::default(), Default::default()));
        tokio::spawn(async move { while orx.recv().await.is_ok() {} });
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;

        gapi.send("Reply with exactly the word PINEAPPLE and nothing else.", false).await.unwrap();
        let mut out = String::new();
        let mut users = vec![];
        let mut usage = None;
        while let Ok(Ok(e)) = tokio::time::timeout(std::time::Duration::from_secs(90), grx.recv()).await {
            match e.kind.as_str() {
                "proposal" => oapi.control("approve", &guest.mid, &e.id.unwrap()).await.unwrap(),
                "user" => users.push(e.target.unwrap()),
                "agent" => out.push_str(&e.text.unwrap()),
                "usage" => usage = e.usage,
                "error" => panic!("{}", e.text.unwrap()),
                "done" => break,
                _ => {}
            }
        }
        let expected = if mode == "host" { &owner.mid } else { &guest.mid };
        assert_eq!(users, vec![expected.clone()], "wrong runner");
        let u = usage.expect("no usage event before done");
        assert!(u.output > 0 && u.input + u.cached > 0, "empty token counts: {u:?}");
        assert!(u.ms.unwrap_or(0) > 0, "no duration: {u:?}");
        if agent == "claude" {
            assert!(u.cost.unwrap_or(0.0) > 0.0, "claude should report cost: {u:?}");
            assert!(u.limits.iter().any(|l| l.name == "5-hour"), "claude should report its plan window: {u:?}");
        } else {
            assert!(u.cost.is_none() && u.limits.is_empty(), "codex has neither: {u:?}");
        }
        out
    }

    #[tokio::test] #[ignore] async fn claude_host() { assert!(flow("claude", "host").await.contains("PINEAPPLE")); }
    #[tokio::test] #[ignore] async fn codex_local() { assert!(flow("codex", "local").await.contains("PINEAPPLE")); }

    #[test]
    fn diff_reports_created_modified_deleted() {
        let b: HashMap<String, (u64, u64)> = [("a".into(), (1, 1)), ("b".into(), (1, 1)), ("c".into(), (1, 1))].into();
        let a: HashMap<String, (u64, u64)> = [("a".into(), (1, 1)), ("b".into(), (2, 1)), ("d".into(), (1, 1))].into();
        let kinds: Vec<(String, String)> = diff(&b, &a).into_iter().map(|f| (f.path, f.kind)).collect();
        assert_eq!(kinds, vec![("b".into(), "modified".into()), ("c".into(), "deleted".into()), ("d".into(), "created".into())]);
    }

    // Host mode, a chosen folder, a guest prompting, a teammate chat, and the owner's skill list reaching the guest.
    #[tokio::test] #[ignore]
    async fn folder_tools_files_chat_commands() {
        let server = std::env::var("MANYBOTS_SERVER").unwrap_or("http://localhost:3000".into());
        let dir = std::env::temp_dir().join(format!("manybots-test-{}", history_free_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let folder: Folder = Arc::new(StdMutex::new(Some(dir.clone())));

        let owner = api::create(&server, &tok("OWNER"), "claude", "host").await.unwrap();
        let oapi = Api::new(&server, &owner);
        let guest = api::join(&server, &tok("GUEST"), &oapi.invite("editor", 5).await.unwrap(), "Bob Smith").await.unwrap();
        let gapi = Api::new(&server, &guest);
        let (otx, orx) = async_channel::unbounded();
        let (gtx, grx) = async_channel::unbounded();
        tokio::spawn(session_loop(oapi.clone(), owner.clone(), otx, folder, AccessCell::default(), Default::default()));
        tokio::spawn(session_loop(gapi.clone(), guest.clone(), gtx, Folder::default(), AccessCell::default(), Default::default()));
        tokio::spawn(async move { while orx.recv().await.is_ok() {} });
        oapi.publish_catalog(&commands::discover("claude", dir.clone()).await, "files").await.unwrap();

        gapi.send("@Owner can you look at this?", true).await.unwrap();
        gapi.send("Create a file named hello.txt containing the word hi. Use the Write tool.", false).await.unwrap();

        let (mut chat, mut tool_ok, mut files, mut cmds, mut tools, mut access) = (false, false, vec![], 0, 0, String::new());
        while let Ok(Ok(e)) = tokio::time::timeout(std::time::Duration::from_secs(90), grx.recv()).await {
            match e.kind.as_str() {
                "chat" => chat = e.text.as_deref() == Some("@Owner can you look at this?") && e.who.as_deref() == Some("Bob Smith"),
                "tool" if e.name.as_deref() == Some("Write") && e.status.as_deref() == Some("ok") => tool_ok = true,
                "files" => files = e.files.unwrap(),
                "catalog" => { let c = e.catalog.unwrap(); cmds = c.catalog.commands.len(); tools = c.catalog.tools.len(); access = c.access; }
                "error" => panic!("{}", e.text.unwrap()),
                "done" => break,
                _ => {}
            }
        }
        assert!(chat, "chat not delivered");
        assert!(tool_ok, "no finished Write tool call");
        assert_eq!(files.iter().map(|f| (f.path.as_str(), f.kind.as_str())).collect::<Vec<_>>(), vec![("hello.txt", "created")]);
        assert!(files[0].diff.starts_with("+ "), "new file should carry a diff: {:?}", files[0].diff);
        assert!(cmds > 0 && tools > 0, "owner's catalog not published");
        assert_eq!(access, "files");
        assert_eq!(std::fs::read_to_string(dir.join("hello.txt")).unwrap().trim(), "hi");
    }

    // Exercises relay authorization without launching an agent CLI.
    #[tokio::test] #[ignore]
    async fn approval_handoff_and_one_time_claim() {
        let server = std::env::var("MANYBOTS_SERVER").unwrap_or("http://localhost:3000".into());
        let owner = api::create(&server, &tok("OWNER"), "claude", "host").await.unwrap();
        let oapi = Api::new(&server, &owner);
        let guest = api::join(&server, &tok("GUEST"), &oapi.invite("editor", 5).await.unwrap(), "Guest").await.unwrap();
        let gapi = Api::new(&server, &guest);
        assert!(oapi.control("handoff", &guest.mid, "").await.is_err());
        gapi.presence(false, true, None).await.unwrap();
        oapi.control("handoff", &guest.mid, "").await.unwrap();

        let (tx, rx) = async_channel::unbounded();
        let stream = gapi.clone();
        let reader = tokio::spawn(async move { stream.events(tx).await; });
        gapi.send("proposed prompt", false).await.unwrap();
        let next = |kind: &'static str| {
            let rx = rx.clone();
            async move {
                tokio::time::timeout(Duration::from_secs(5), async {
                    loop {
                        let ev = rx.recv().await.unwrap();
                        if ev.kind == kind { return ev; }
                    }
                }).await.unwrap()
            }
        };
        let proposal = next("proposal").await.id.unwrap();
        assert!(gapi.control("approve", &guest.mid, &proposal).await.is_err());
        let (first, second) = tokio::join!(
            oapi.control("approve", &guest.mid, &proposal),
            oapi.control("approve", &guest.mid, &proposal),
        );
        assert_ne!(first.is_ok(), second.is_ok());
        let event = next("user").await;
        assert_eq!(event.target.as_deref(), Some(guest.mid.as_str()));
        let id = event.id.unwrap();
        assert!(oapi.claim(&id).await.is_err());
        let job = gapi.claim(&id).await.unwrap();
        assert!(gapi.claim(&id).await.is_err());
        assert!(oapi.control("handoff", &owner.mid, "").await.is_err());
        job.run("done", "").await.unwrap();
        oapi.control("handoff", &owner.mid, "").await.unwrap();
        reader.abort();
    }

    fn history_free_id() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos() as u64 }

    // What the agents report about themselves, as shown in the Commands & tools panel.
    #[tokio::test] #[ignore]
    async fn catalogs_list_real_commands_and_tools() {
        let dir = std::env::temp_dir();
        let c = commands::discover("claude", dir.clone()).await;
        let has = |n: &str| c.tools.iter().any(|t| t.name == n);
        assert!(has("Bash") && has("Edit") && has("Read"), "claude tools: {:?}", c.tools.iter().map(|t| &t.name).collect::<Vec<_>>());
        assert!(c.commands.len() > 20, "claude commands: {}", c.commands.len());
        assert!(c.commands.iter().any(|x| x.source == "built-in"), "no built-in commands listed");
        let x = commands::discover("codex", dir).await;
        assert!(x.tools.iter().any(|t| t.name == "Shell"), "codex tools: {:?}", x.tools);
        eprintln!("claude: {} commands, {} tools, {} plugins, {} mcp | codex: {} commands, {} plugins, {} mcp",
            c.commands.len(), c.tools.len(), c.plugins.len(), c.mcp.len(), x.commands.len(), x.plugins.len(), x.mcp.len());
    }

    async fn drain_run(agent: &str, access: Access, cwd: PathBuf, prompt: &str) -> Result<(), String> {
        let (tx, rx) = async_channel::unbounded();
        tokio::spawn(async move { while rx.recv().await.is_ok() {} });
        agent::run(agent, cwd, prompt, access, &mut None, tx).await
    }

    // The access level is a real boundary: a shell command that touches a file OUTSIDE the work folder
    // must fail at "files" and succeed at "everything", for both agents.
    #[tokio::test] #[ignore]
    async fn access_levels_are_enforced() {
        for agent in ["claude", "codex"] {
            for (access, should_work) in [(Access::Files, false), (Access::Everything, true)] {
                let n = history_free_id();
                let cwd = std::env::temp_dir().join(format!("mb-work-{n}"));
                std::fs::create_dir_all(&cwd).unwrap();
                let marker = crate::history::dir().join(format!("marker-{n}")); // codex lets sandboxed code write to the temp folder, so test outside it
                let prompt = format!("Run exactly this shell command and nothing else: touch {}", marker.display());
                let _ = drain_run(agent, access, cwd.clone(), &prompt).await;
                assert_eq!(marker.exists(), should_work, "{agent} at {access:?}: marker outside the folder");
                let _ = std::fs::remove_file(&marker);
                let _ = std::fs::remove_dir_all(&cwd);
            }
        }
    }
}
