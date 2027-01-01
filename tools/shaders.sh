#!/usr/bin/env bash
# Turns every WGSL shader into SPIR-V for Vulkan with naga. Browsers read the WGSL itself.
# `tools/shaders.sh --check` changes nothing and fails when a .spv is out of date.
set -euo pipefail
cd "$(dirname "$0")/.."
naga="${NAGA:-.tools/naga}"
command -v "$naga" >/dev/null || [ -x "$naga" ] || [ -x "$naga.exe" ] || { echo "naga is missing: run tools/install_naga.sh"; exit 1; }
[ -x "$naga.exe" ] && naga="$naga.exe"
new="$(mktemp -d)"
trap 'rm -rf "$new"' EXIT
for source in assets/shaders/*.wgsl; do
    name="$(basename "$source" .wgsl)"
    "$naga" "$source" "$new/$name.spv"
    if [ "${1:-}" = --check ]; then
        cmp -s "$new/$name.spv" "assets/shaders/$name.spv" || { echo "assets/shaders/$name.spv is out of date: run tools/shaders.sh"; exit 1; }
    else
        cp "$new/$name.spv" "assets/shaders/$name.spv"
    fi
done
echo "shaders ok"
