#!/usr/bin/env bash
# Installs the exact Blood compiler this repository is pinned to, after checking its SHA-256.
# Usage: tools/install_blood.sh FOLDER   (works on Linux, macOS and Git Bash on Windows)
set -euo pipefail
folder=$1
here=$(cd "$(dirname "$0")" && pwd)
version=0.0.28
case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) name=linux-x86_64.tar.gz ;;
    Linux-aarch64) name=linux-arm64.tar.gz ;;
    Darwin-arm64) name=macos-arm64.tar.gz ;;
    MINGW*-x86_64 | MSYS*-x86_64) name=windows-x86_64.zip ;;
    *) echo "Blood $version has no build for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac
file="blood-$version-$name"
mkdir -p "$folder"
cd "$folder"
curl -fsSL --retry 3 -o "$file" "https://github.com/anomalyco/blood/releases/download/v$version/$file"
want=$(grep "  $file\$" "$here/blood.sha256" | cut -d' ' -f1)
have=$( (sha256sum "$file" 2>/dev/null || shasum -a 256 "$file") | cut -d' ' -f1)
[ "$want" = "$have" ] || { echo "$file does not match tools/blood.sha256" >&2; exit 1; }
case "$file" in
    *.zip) /c/Windows/System32/tar.exe -xf "$file"; bin=$folder/bin ;;
    *) tar xzf "$file"; bin=$folder ;;
esac
rm "$file"
echo "$bin"
