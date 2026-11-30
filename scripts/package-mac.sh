#!/bin/sh
# Zips the built app into public/downloads so the website can offer it. Run desktop/bundle.sh first.
set -e
APP=desktop/target/manybots.app
[ -d "$APP" ] || { echo "build it first: cd desktop && ./bundle.sh"; exit 1; }
mkdir -p public/downloads
OUT=public/downloads/manybots-macos-arm64.zip
rm -f "$OUT"
ditto -c -k --keepParent "$APP" "$OUT"
(cd public/downloads && shasum -a 256 manybots-macos-arm64.zip > manybots-macos-arm64.zip.sha256)
# Installer disk image: the app plus an Applications shortcut to drag it onto.
DMG=public/downloads/manybots-macos-arm64.dmg
rm -rf desktop/target/dmg "$DMG" && mkdir -p desktop/target/dmg
cp -R "$APP" desktop/target/dmg/ && ln -s /Applications desktop/target/dmg/Applications
hdiutil create -quiet -volname manybots -srcfolder desktop/target/dmg -ov -format UDZO "$DMG"
(cd public/downloads && shasum -a 256 manybots-macos-arm64.dmg > manybots-macos-arm64.dmg.sha256)
ls -lh "$OUT" | awk '{print $5, $9}'
# The app checks this file for updates: bump `version` in desktop/Cargo.toml for each release you ship.
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' desktop/Cargo.toml | head -1)
SUM=$(cut -d' ' -f1 public/downloads/manybots-macos-arm64.zip.sha256)
printf '{"version":"%s","sha256":"%s","file":"manybots-macos-arm64.zip"}\n' "$VERSION" "$SUM" > public/downloads/latest.json
node scripts/sign-release.mjs public/downloads/latest.json
cat public/downloads/latest.json
