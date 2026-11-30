#!/bin/sh
# Builds the Linux release: target/manybots-linux-<arch>.tar.gz holding the binary, a .desktop entry, the icon and
# install.sh (copies them into ~/.local and registers the manybots:// links). Run it on Linux.
# Usage: MANYBOTS_SERVER=https://your-relay.example ./bundle-linux.sh
# Build needs: a C toolchain, pkg-config, libxkbcommon-dev, libwayland-dev, libxcb1-dev, libfontconfig-dev, libvulkan-dev.
set -e
# Compiled in: the app reads this repo's latest GitHub release for updates.
export MANYBOTS_REPO=${MANYBOTS_REPO:-ashutoshswamy/manybots}
cd "$(dirname "$0")"
cargo build --release
ARCH=$(uname -m)
D=target/linux-dist/manybots
rm -rf target/linux-dist && mkdir -p "$D"
cp target/release/manybots "$D/manybots"
cp ../public/logo.svg "$D/manybots.svg"
cat > "$D/manybots.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=manybots
Comment=Work with coding agents together
Exec=manybots %u
Icon=manybots
Terminal=false
Categories=Development;
MimeType=x-scheme-handler/manybots;
DESKTOP
cat > "$D/install.sh" <<'INSTALL'
#!/bin/sh
# Installs manybots for the current user. The app updates itself in place afterwards.
set -e
cd "$(dirname "$0")"
mkdir -p ~/.local/bin ~/.local/share/applications ~/.local/share/icons/hicolor/scalable/apps
install -m 755 manybots ~/.local/bin/manybots
cp manybots.svg ~/.local/share/icons/hicolor/scalable/apps/manybots.svg
sed "s|^Exec=manybots|Exec=$HOME/.local/bin/manybots|" manybots.desktop > ~/.local/share/applications/manybots.desktop
command -v update-desktop-database >/dev/null && update-desktop-database ~/.local/share/applications || true
command -v xdg-mime >/dev/null && xdg-mime default manybots.desktop x-scheme-handler/manybots || true
echo "installed to ~/.local/bin/manybots (make sure that folder is on your PATH)"
INSTALL
chmod +x "$D/install.sh"
OUT="target/manybots-linux-$ARCH.tar.gz"
tar -czf "$OUT" -C target/linux-dist manybots
echo "built desktop/$OUT"
