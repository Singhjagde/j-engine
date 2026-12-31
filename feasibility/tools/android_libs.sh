#!/usr/bin/env bash
# Builds Box3D for 64-bit Android phones, into mobile/vendor/lib.
# Usage: tools/android_libs.sh NDK_FOLDER
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
bin=$(ls -d "$1"/toolchains/llvm/prebuilt/*/bin)
work=$(mktemp -d)
cd "$here/physics/vendor/box3d"
for f in src/*.c; do
    "$bin/clang" --target=aarch64-linux-android28 -std=c17 -O2 -fPIC -DNDEBUG -Iinclude -Isrc -c "$f" -o "$work/$(basename "$f" .c).o"
done
mkdir -p "$here/mobile/vendor/lib"
rm -f "$here/mobile/vendor/lib/libbox3d.a"
"$bin/llvm-ar" rcsD "$here/mobile/vendor/lib/libbox3d.a" "$work"/*.o
rm -rf "$work"
