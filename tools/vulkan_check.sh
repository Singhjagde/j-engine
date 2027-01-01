#!/usr/bin/env bash
# Runs a command with Vulkan's own checks on and fails when they report anything.
# Usage: tools/vulkan_check.sh command... (for `blood test` add --show-output, or nothing is seen)
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
if [ -d "$root/.tools/vulkan-sdk/Bin" ]; then
    export VK_LAYER_PATH="$(cygpath -w "$root/.tools/vulkan-sdk/Bin")"
fi
export VK_INSTANCE_LAYERS=VK_LAYER_KHRONOS_validation VK_LAYER_VALIDATE_SYNC=1 VK_LOADER_DEBUG=layer
out="$(mktemp)"
"$@" > "$out" 2>&1
code=$?
grep -vE '^\[Vulkan Loader\]|^\s*$' "$out"
if ! grep -q 'Insert instance layer "VK_LAYER_KHRONOS_validation"' "$out"; then
    echo "vulkan_check: the checks did not run; is VK_LAYER_KHRONOS_validation installed?"
    code=1
elif grep -qE 'VUID|Validation (Error|Warning)|SYNC-HAZARD' "$out"; then
    echo "vulkan_check: the checks found problems"
    code=1
fi
rm -f "$out"
exit $code
