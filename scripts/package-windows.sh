#!/bin/sh
# Builds the Windows release into public/downloads/manybots-windows-x86_64.zip: manybots.exe plus install.ps1, which
# registers the manybots:// links. Run it in Git Bash on Windows. No self-update there yet, so no manifest.
set -e
(cd desktop && cargo build --release)
D=desktop/target/windows-dist/manybots
rm -rf desktop/target/windows-dist && mkdir -p "$D" public/downloads
cp desktop/target/release/manybots.exe "$D/"
cat > "$D/install.ps1" <<'PS'
# Registers manybots:// links for this user and adds a Start menu shortcut. Run: powershell -ExecutionPolicy Bypass -File install.ps1
$exe = Join-Path $PSScriptRoot "manybots.exe"
$k = "HKCU:\Software\Classes\manybots"
New-Item -Force "$k\shell\open\command" | Out-Null
Set-ItemProperty $k "(default)" "URL:manybots"
New-ItemProperty -Force $k "URL Protocol" -Value "" | Out-Null
Set-ItemProperty "$k\shell\open\command" "(default)" "`"$exe`" `"%1`""
$s = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\manybots.lnk")
$s.TargetPath = $exe; $s.Save()
Write-Host "registered $exe"
PS
F=manybots-windows-x86_64.zip
rm -f "public/downloads/$F"
(cd desktop/target/windows-dist && powershell -NoProfile -Command "Compress-Archive -Path manybots -DestinationPath ../../../public/downloads/$F")
(cd public/downloads && sha256sum "$F" > "$F.sha256")

# Setup wizard (Inno Setup, preinstalled on GitHub's Windows runners): installs per user and registers manybots:// links.
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' desktop/Cargo.toml | head -1)
cat > desktop/target/setup.iss <<ISS
[Setup]
AppName=manybots
AppVersion=$VERSION
DefaultDirName={autopf}\\manybots
PrivilegesRequired=lowest
OutputDir=$(cygpath -w "$PWD/public/downloads")
OutputBaseFilename=manybots-windows-x86_64-setup
[Files]
Source: "$(cygpath -w "$PWD/desktop/target/release/manybots.exe")"; DestDir: "{app}"
[Icons]
Name: "{autoprograms}\\manybots"; Filename: "{app}\\manybots.exe"
[Registry]
Root: HKCU; Subkey: "Software\\Classes\\manybots"; ValueType: string; ValueData: "URL:manybots"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\\Classes\\manybots"; ValueName: "URL Protocol"; ValueType: string; ValueData: ""
Root: HKCU; Subkey: "Software\\Classes\\manybots\\shell\\open\\command"; ValueType: string; ValueData: """{app}\\manybots.exe"" ""%1"""
ISS
ISCC=${ISCC:-"/c/Program Files (x86)/Inno Setup 6/ISCC.exe"}
"$ISCC" "$(cygpath -w "$PWD/desktop/target/setup.iss")" >/dev/null
(cd public/downloads && sha256sum manybots-windows-x86_64-setup.exe > manybots-windows-x86_64-setup.exe.sha256)
