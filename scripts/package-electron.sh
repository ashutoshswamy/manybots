#!/bin/sh
# Collects the electron-builder output (electron/dist) into public/downloads with checksums, under the names the website links to.
# Run `npm run dist` in electron/ first.
set -e
D=electron/dist
mkdir -p public/downloads
# electron-builder names Linux packages amd64/arm64; the site and uname say x86_64/aarch64.
for f in "$D"/manybots-linux-*.deb "$D"/manybots-linux-*.AppImage; do
  [ -e "$f" ] || continue
  n=$(basename "$f" | sed 's/-amd64/-x86_64/; s/-x64/-x86_64/; s/-arm64/-aarch64/')
  [ "$f" = "$D/$n" ] || mv "$f" "$D/$n"
done
for f in "$D"/manybots-macos-*.dmg "$D"/manybots-macos-*.zip "$D"/manybots-windows-*.exe "$D"/manybots-linux-*.deb "$D"/manybots-linux-*.AppImage; do
  [ -e "$f" ] || continue
  cp "$f" public/downloads/
  (cd public/downloads && (sha256sum "$(basename "$f")" 2>/dev/null || shasum -a 256 "$(basename "$f")") > "$(basename "$f").sha256")
  ls -lh "$f" | awk '{print $5, $9}'
done
