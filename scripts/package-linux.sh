#!/bin/sh
# Copies the Linux build into public/downloads and writes the manifest the app's updater reads. Run desktop/bundle-linux.sh first.
set -e
ARCH=$(uname -m)
SRC=desktop/target/manybots-linux-$ARCH.tar.gz
[ -f "$SRC" ] || { echo "build it first: cd desktop && ./bundle-linux.sh"; exit 1; }
mkdir -p public/downloads
cp "$SRC" public/downloads/
F=manybots-linux-$ARCH.tar.gz
SUM=$(cd public/downloads && (sha256sum "$F" 2>/dev/null || shasum -a 256 "$F") | cut -d' ' -f1)
echo "$SUM  $F" > "public/downloads/$F.sha256"
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' desktop/Cargo.toml | head -1)
printf '{"version":"%s","sha256":"%s","file":"%s"}\n' "$VERSION" "$SUM" "$F" > "public/downloads/latest-linux-$ARCH.json"
node scripts/sign-release.mjs "public/downloads/latest-linux-$ARCH.json"
cat "public/downloads/latest-linux-$ARCH.json"

# .deb for apt-based distros (the tarball above is what the app updates itself from).
if command -v dpkg-deb >/dev/null; then
  DEB_ARCH=$([ "$ARCH" = x86_64 ] && echo amd64 || echo arm64)
  R=desktop/target/deb; rm -rf "$R"
  mkdir -p "$R/DEBIAN" "$R/usr/bin" "$R/usr/share/applications" "$R/usr/share/icons/hicolor/scalable/apps"
  tar -xzf "$SRC" -C desktop/target
  install -m 755 desktop/target/manybots/manybots "$R/usr/bin/manybots"
  cp public/logo.svg "$R/usr/share/icons/hicolor/scalable/apps/manybots.svg"
  cp desktop/target/manybots/manybots.desktop "$R/usr/share/applications/manybots.desktop"
  printf 'Package: manybots\nVersion: %s\nArchitecture: %s\nMaintainer: manybots\nDescription: Work with coding agents together\n' "$VERSION" "$DEB_ARCH" > "$R/DEBIAN/control"
  DEB=manybots-linux-$ARCH.deb
  dpkg-deb --build --root-owner-group "$R" "public/downloads/$DEB" >/dev/null
  (cd public/downloads && sha256sum "$DEB" > "$DEB.sha256")
fi
