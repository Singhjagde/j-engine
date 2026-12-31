#!/usr/bin/env bash
# Builds Box3D and the C library it needs for the browser, into web/vendor/lib.
# Usage: tools/web_libs.sh WASI_SYSROOT BUILTINS_A
# Both come from WebAssembly/wasi-sdk, tag wasi-sdk-35 (wasi-sysroot-35.0+m and libclang_rt-35.0+m).
# Needs clang and llvm-ar on PATH.
set -euo pipefail
root=$1
builtins=$2
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
cd "$here/physics/vendor/box3d"
for f in src/*.c; do
    clang --target=wasm32-wasip1 --sysroot="$root" -std=c17 -O2 -DNDEBUG -mbulk-memory \
        -ffile-prefix-map="$here"=. -Iinclude -Isrc -c "$f" -o "$work/$(basename "$f" .c).o"
done
mkdir -p "$here/web/vendor/lib"
rm -f "$here/web/vendor/lib/libbox3d.a"
(cd "$work" && llvm-ar rcsD "$here/web/vendor/lib/libbox3d.a" ./*.o)
cp "$root/lib/wasm32-wasip1/libc.a" "$here/web/vendor/lib/libc.a"
cp "$builtins" "$here/web/vendor/lib/libbuiltins.a"
rm -rf "$work"
ls -l "$here/web/vendor/lib"
