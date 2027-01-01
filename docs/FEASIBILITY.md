# Can J Engine be written in Blood?

Milestone 1. Checked on 31 December 2026 with **Blood 0.0.28** (build 905363dd), the version this repository is pinned to. Every "yes" below was built and run on that system by the programs in [`feasibility/`](../feasibility/), and the tests run again on every push. The window probe is gone since version 0.2.0: the editor itself now opens windows and draws with Vulkan and WebGPU on these systems.

**Answer: yes. None of the four checks in the plan rules Blood out. Phones are the least proven part: their libraries build, but nothing has run on a phone.**

## Results

| | Windows x64 | Linux x64 and ARM | macOS (Apple chip) | Browser (Chrome) | Android ARM64 | iPhone |
| --- | --- | --- | --- | --- | --- | --- |
| Blood installs | yes | yes | yes | not needed | not needed | not needed |
| Engine 0.1.0 tests (35) | yes | yes | yes | - | - | - |
| Physics, Box3D | yes | yes | yes | yes | builds only | builds only |
| Sound, miniaudio | yes, also real speakers | yes, no speakers | yes, no speakers | not used | not tried | not tried |
| Window, GLFW | yes | yes | yes | not needed | not needed | not needed |
| Graphics starts | Vulkan, Intel and NVIDIA | Vulkan, software driver | Vulkan through MoltenVK, virtual graphics card | WebGPU, draws a triangle | not tried | not tried |
| Code swapped while running | 0.5 to 1.3 s | 0.1 to 0.4 s | 0.2 to 1.5 s | not tried here | - | - |

GitHub's Windows machine has no Vulkan driver, so at first Vulkan on Windows was checked on a desktop PC only. The tests now use the software driver that Chrome brings along. Engine 0.1.0 already reloads game code in the browser in about 3 seconds, by a different method.

## What each test does

| Part | Test |
| --- | --- |
| Physics | Box3D drops a box and a ball on a floor. Both come to rest within 2 cm of the right height. Windows and the browser give the same number, 0.4999296. |
| Sound | miniaudio mixes a 440 Hz tone. The test checks its pitch and loudness. |
| Window and Vulkan | GLFW opened a hidden window, Vulkan started, and every graphics card was opened. Now `tools/pictures_test.mjs` checks whole pictures of the editor. |
| Swapping code | A program keeps running while its game code is edited and rebuilt twice. The new code takes over and the game state stays. |
| Browser | Blood draws a triangle through WebGPU in headless Chrome. The test reads the pixels back, runs the physics, and checks that Blood and C do not overwrite each other's memory. |

## What this means for the plan

1. **Physics: Box3D instead of Jolt.** Jolt is C++, which Blood cannot call without an extra layer in C. Box3D is plain C, MIT licensed, made by the author of Box2D, and already runs in the browser build. It is young (v0.1.0, June 2026), so the engine keeps it behind its own physics interface.
2. **Browser glue has to be JavaScript.** Browsers offer WebGPU, sound and input only to JavaScript. The page needs a small JavaScript file; all decisions stay in Blood.
3. **Sound in the browser uses Web Audio directly.** miniaudio's own browser support needs a different compiler (Emscripten), so it is used on desktop and mobile only.
4. **Libraries for the browser and Android are built ahead of time** by scripts in `feasibility/tools/`. Blood compiles the C code itself on Windows, Linux, macOS and iOS.
5. **Game state must have a fixed layout** to survive a code swap. This suits entities and components kept in plain tables.
6. **Maths needs no outside library.** Blood's own `math` package has vectors, matrices and quaternions.

## Risks

- **Web builds need a recent linker.** With LLVM 18, Blood and the C library got bad memory and the physics crashed. LLVM 22 and 23 work. `feasibility/tools/wasm_test.mjs` catches it, and the export tool will have to check the version.
- **Blood changes very fast.** Its release page shows ten versions between 22 and 30 December 2026, and it promises no compatibility before 1.0. The version stays pinned, and each upgrade is a job of its own.
- **Blood on Windows is marked experimental** by its makers.
- **No Intel Macs.** Blood has no build for them.
- **Only 64-bit ARM Android.** That covers current phones, but not the Android emulator on an ordinary PC.
- **Shaders.** WebGPU reads WGSL and Vulkan reads SPIR-V. Settled in version 0.2.0: naga turns one into the other ahead of time, and both show the same picture.

## Not tested

- Any real phone or tablet. Android and iPhone libraries were built, not run.
- The WebGL 2 fallback for the new renderer.
- Firefox and Safari.
- Real speakers and real graphics cards on Linux and macOS. The test machines have neither.

## Run it yourself

From `feasibility/`, with Blood 0.0.28 and Clang on the path:

```
blood test physics audio
blood run speaker
node tools/hot_test.mjs
```

For the browser test, run `tools/web_libs.sh` once (its first lines say what to download), then:

```
mkdir -p out/web && cp web/page/* out/web/
blood build web --emit cdylib --target wasm32-wasip1 -o out/web/web.wasm
node tools/wasm_test.mjs out/web/web.wasm
node tools/browser_test.mjs
```
