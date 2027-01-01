# Work of others in this repository

| Project | Version | License | Where |
| --- | --- | --- | --- |
| [GLFW](https://github.com/glfw/glfw) | 3.5.1 (d9d6f0f) | zlib | `host/glfw/vendor`, in the program for computers |
| [Inter](https://github.com/rsms/inter), Regular and SemiBold | 4.1 | SIL Open Font License 1.1 | `assets/fonts`, in every version of the editor |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), Regular | 2.304 | SIL Open Font License 1.1 | `assets/fonts`, in every version of the editor |
| [Box3D](https://github.com/erincatto/box3d) | v0.1.0 (8441b4a) | MIT | `feasibility/physics/vendor/box3d`, not in the engine yet |
| [miniaudio](https://github.com/mackron/miniaudio) | 0.11.26 (877ea4a) | Public domain or MIT-0 | `feasibility/audio/vendor/miniaudio`, not in the engine yet |

Programs made with [Blood](https://github.com/anomalyco/blood) 0.0.28 contain parts of its libraries: among others those that draw letters and SVG pictures, read images, compress files and serve web pages. They have the MIT license, and some derive from works that Blood's own notices list.

The full texts are in [`assets/licenses`](assets/licenses), and the editor shows them under Help, About J Engine, Licenses.

Icons, the logo, the templates, the sample games and the pictures in `tests` and `docs` are original work and have the license of this repository.

## Tools that are not stored here

- [naga](https://github.com/gfx-rs/wgpu) 31.0.1 (MIT or Apache 2.0) turns the shaders into the form that Vulkan reads. `tools/install_naga.sh` fetches it for people who change a shader.
- Web builds of the physics probe link two files that `feasibility/tools/web_libs.sh` takes from [wasi-sdk 35](https://github.com/WebAssembly/wasi-sdk) (wasi-libc and LLVM compiler-rt).
