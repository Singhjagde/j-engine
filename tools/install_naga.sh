#!/usr/bin/env bash
# Installs naga, which turns our WGSL shaders into SPIR-V, after checking its SHA-256. Only people who
# change a shader need it; the SPIR-V files are in the repository.
# Usage: tools/install_naga.sh [FOLDER]   (.tools unless you name another, where tools/shaders.sh looks)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
folder=${1:-$here/../.tools}
version=31.0.1
case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) name=x86_64-unknown-linux-gnu ;;
    Linux-aarch64) name=aarch64-unknown-linux-gnu ;;
    Darwin-arm64) name=aarch64-apple-darwin ;;
    MINGW*-x86_64 | MSYS*-x86_64) name=x86_64-pc-windows-msvc ;;
    *) echo "there is no naga $version for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac
file="naga-cli-$version-$name.tar.gz"
mkdir -p "$folder"
cd "$folder"
curl -fsSL --retry 3 -o "$file" "https://github.com/cargo-bins/cargo-quickinstall/releases/download/naga-cli-$version/$file"
want=$(grep "  $file\$" "$here/naga.sha256" | cut -d' ' -f1)
have=$( (sha256sum "$file" 2>/dev/null || shasum -a 256 "$file") | cut -d' ' -f1)
[ "$want" = "$have" ] || { echo "$file does not match tools/naga.sha256" >&2; exit 1; }
tar xzf "$file"
rm "$file"
ls naga*
