//! Voice input. macOS speech recognition has no Rust API, so a small Swift helper does the listening. macOS asks for
//! microphone and speech permission on behalf of whichever app *owns* the process, and aborts a process whose app has
//! no usage description. So the helper is its own tiny app bundle (own identity, own Info.plist), started through
//! LaunchServices, and it reports back through a text file: "T:<transcript so far>", "E:<error>" or "D" (done).
//! It is compiled once on first use (needs `swiftc` from the Xcode command line tools) and cached in ~/.manybots.
//! Deleting the file tells the helper to stop.
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

const SWIFT: &str = r#"
import Foundation
import Speech
import AVFoundation

let args = CommandLine.arguments
let mode = args.count > 1 ? args[1] : "listen"
let path = args.count > 2 ? args[2] : ""

func out(_ s: String) {
    if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write((s + "\n").data(using: .utf8)!); try? h.close() }
}
func fail(_ m: String) -> Never { out("E:" + m); exit(1) }

// The app removes the file when it stops listening.
Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { _ in if !FileManager.default.fileExists(atPath: path) { exit(0) } }

func begin(_ rec: SFSpeechRecognizer) {
    let engine = AVAudioEngine()
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    if rec.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
    let input = engine.inputNode
    input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buf, _ in request.append(buf) }
    engine.prepare()
    do { try engine.start() } catch { fail("could not start the microphone: \(error.localizedDescription)") }
    rec.recognitionTask(with: request) { result, error in
        if let r = result { out("T:" + r.bestTranscription.formattedString.replacingOccurrences(of: "\n", with: " ")) }
        if error != nil || (result?.isFinal ?? false) { if error != nil && result == nil { fail("speech recognition stopped: \(error!.localizedDescription)") }; out("D"); exit(0) }
    }
}

SFSpeechRecognizer.requestAuthorization { status in
    if mode == "auth" {
        AVCaptureDevice.requestAccess(for: .audio) { _ in out("D"); exit(0) }
        return
    }
    guard status == .authorized else { fail("speech recognition is not allowed. Enable manybots voice in System Settings > Privacy & Security > Speech Recognition.") }
    AVCaptureDevice.requestAccess(for: .audio) { ok in
        guard ok else { fail("microphone access is not allowed. Enable manybots voice in System Settings > Privacy & Security > Microphone.") }
        DispatchQueue.main.async {
            guard let rec = SFSpeechRecognizer(locale: Locale.current) ?? SFSpeechRecognizer(), rec.isAvailable else { fail("speech recognition is not available") }
            begin(rec)
        }
    }
}
RunLoop.main.run()
"#;

const PLIST: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.manybots.voice</string>
<key>CFBundleName</key><string>manybots voice</string>
<key>CFBundleExecutable</key><string>voice-helper</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
<key>NSMicrophoneUsageDescription</key><string>manybots listens so you can dictate prompts.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>manybots turns your speech into text for the prompt box.</string>
</dict></plist>
"#;

/// The compiled helper app, building it first if needed.
async fn helper() -> Result<PathBuf, String> {
    if !cfg!(target_os = "macos") { return Err("voice input is only available on macOS".into()); }
    let app = crate::history::dir().join(format!("manybots-voice-{:x}.app", SWIFT.len() + PLIST.len()));
    let (macos, exe) = (app.join("Contents/MacOS"), app.join("Contents/MacOS/voice-helper"));
    if exe.exists() { return Ok(app); }
    let _ = std::fs::remove_dir_all(&app);
    std::fs::create_dir_all(&macos).map_err(|e| e.to_string())?;
    let src = app.join("voice-helper.swift");
    std::fs::write(&src, SWIFT).and_then(|_| std::fs::write(app.join("Contents/Info.plist"), PLIST)).map_err(|e| e.to_string())?;
    let out = Command::new("swiftc").arg("-O").arg("-o").arg(&exe).arg(&src).output().await
        .map_err(|_| "voice input needs the Swift compiler. Run xcode-select --install.".to_string())?;
    let _ = std::fs::remove_file(&src);
    if !out.status.success() { let _ = std::fs::remove_dir_all(&app); return Err(format!("could not build the voice helper: {}", String::from_utf8_lossy(&out.stderr).lines().next().unwrap_or(""))); }
    // Signing binds Info.plist to the bundle; without it macOS ignores the usage descriptions.
    let sign = Command::new("codesign").args(["--force", "--sign", "-"]).arg(&app).output().await;
    if !sign.is_ok_and(|o| o.status.success()) { let _ = std::fs::remove_dir_all(&app); return Err("could not sign the voice helper (needs the Xcode command line tools)".into()); }
    Ok(app)
}

/// Removes the report file when the listening task ends or is aborted, which tells the helper to quit.
struct Report(PathBuf);
impl Drop for Report { fn drop(&mut self) { let _ = std::fs::remove_file(&self.0); } }

/// Run the helper in a mode until it reports "D" or an error. `on_text` gets each transcript so far.
async fn run(mode: &str, on_text: impl Fn(String)) -> Result<(), String> {
    let app = helper().await?;
    let log = crate::history::dir().join(format!("voice-{mode}.log"));
    std::fs::write(&log, "").map_err(|e| e.to_string())?;
    let _report = Report(log.clone());
    let mut child = Command::new("open").args(["-n", "-W", "-g", "-a"]).arg(&app).arg("--args").arg(mode).arg(&log)
        .stdout(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true).spawn().map_err(|e| e.to_string())?;
    let (mut seen, mut exited) = (0usize, None);
    loop {
        let text = std::fs::read_to_string(&log).unwrap_or_default();
        for l in text.get(seen..).unwrap_or("").split_inclusive('\n').filter(|l| l.ends_with('\n')) {
            seen += l.len();
            let l = l.trim_end();
            if let Some(t) = l.strip_prefix("T:") { on_text(t.to_string()); }
            else if let Some(e) = l.strip_prefix("E:") { return Err(e.to_string()); }
            else if l == "D" { return Ok(()); }
        }
        if let Some(ok) = exited { return if ok { Ok(()) } else { Err("the voice helper could not start".into()) }; }
        tokio::select! {
            st = child.wait() => exited = Some(st.is_ok_and(|s| s.success())),
            _ = tokio::time::sleep(Duration::from_millis(120)) => {}
        }
    }
}

/// Listen until the task is aborted. `on_text` gets the whole transcript so far each time it grows.
pub async fn listen(on_text: impl Fn(String), on_end: impl FnOnce(Result<(), String>)) {
    on_end(run("listen", on_text).await);
}

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

/// Ask for everything manybots may need, once, right after sign-in: microphone and speech (voice input) and screen
/// recording (browser screenshots). Denied is fine; the feature that needs it explains how to enable it.
pub async fn ask_permissions() {
    let marker = crate::history::dir().join("permissions-asked");
    if marker.exists() || !cfg!(target_os = "macos") { return; }
    let _ = std::fs::write(&marker, "");
    #[cfg(target_os = "macos")]
    // SAFETY: plain CoreGraphics calls with no arguments.
    unsafe { if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess(); } }
    let _ = run("auth", |_| {}).await;
}

#[cfg(test)]
mod tests {
    /// The helper source must compile, or the first press of the microphone button fails for everyone.
    #[test]
    #[cfg(target_os = "macos")]
    fn helper_compiles() {
        let dir = std::env::temp_dir().join(format!("mb-voice-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (src, bin) = (dir.join("v.swift"), dir.join("v"));
        std::fs::write(&src, super::SWIFT).unwrap();
        let out = std::process::Command::new("swiftc").arg("-o").arg(&bin).arg(&src).output();
        let Ok(out) = out else { return }; // no Swift on this machine
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
