#!/bin/sh
# Builds manybots.app and registers the manybots:// scheme with macOS, so links like manybots://auth?code=... open the app.
# Usage: MANYBOTS_SERVER=https://your-relay.example ./bundle.sh        (PROFILE=debug for a fast build)
set -e
# Compiled in: the app reads this repo's latest GitHub release for updates.
export MANYBOTS_REPO=${MANYBOTS_REPO:-ashutoshswamy/manybots}
PROFILE=${PROFILE:-release}
if [ "$PROFILE" = "release" ]; then cargo build --release; else cargo build; fi
A=target/manybots.app
rm -rf "$A" && mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources"
cp assets/AppIcon.icns "$A/Contents/Resources/AppIcon.icns"
cp "target/$PROFILE/manybots" "$A/Contents/MacOS/manybots"
cat > "$A/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>manybots</string>
  <key>CFBundleIdentifier</key><string>dev.manybots.app</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleExecutable</key><string>manybots</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>manybots listens so you can dictate prompts.</string>
  <key>NSSpeechRecognitionUsageDescription</key><string>manybots turns your speech into text for the prompt box.</string>
  <key>CFBundleURLTypes</key><array><dict>
    <key>CFBundleURLName</key><string>manybots sign-in and invites</string>
    <key>CFBundleURLSchemes</key><array><string>manybots</string></array>
  </dict></array>
</dict></plist>
PLIST
# macOS only learns about a URL scheme when it sees the app; do that now instead of waiting for Finder to notice.
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$A"
echo "built and registered $A (move it to /Applications to keep it)"
