# J Engine

A free game engine with an editor modeled on the layout and way of working of [Unity](https://unity.com), written in the [Blood](https://github.com/anomalyco/blood) language. The editor runs as a program on a computer and as a page in a browser. Everything can also be done from a terminal, so that Claude Code and other AI coding tools can work with it.

![The editor with a physics scene open](docs/editor-scene.png)

**This branch is unfinished work.** It replaces the window of version 0.2.0. Building scenes from objects and components, materials, lights and shadows, and Play mode with physics work. Scripts do not run inside the editor yet, and games cannot be exported from it. Some automatic tests still expect the old window and fail.

The plan below is the one for version 0.2.0 and will be rewritten.

| Stage | What you can do after it | |
| --- | --- | --- |
| 1. The editor window | Open it, look around and make a project | done |
| 2. Building a scene | Put a scene together with the mouse, and play it | next |
| 3. Code in Blood | Write a script and see the change at once | |
| 4. 3D | Models, materials, lights, shadows, physics | |
| 5. 2D | Sprites, tile maps, 2D physics and lights | |
| 6. Animation, sound and game menus | | |
| 7. Easy mode | Make a game from ready-made parts, without code | |
| 8. Export and share | Web, Windows, Linux, Mac, Android, iPhone | |
| 9. Prove it | Whole games, a manual, version 1.0 | |

The full list is in [docs/plan](docs/plan/index.html). Buttons that belong to a later stage are gray and say so. Until then, the command-line tool `bengine` [makes web games from text files](#make-a-web-game-today).

J Engine has its own code, name and icons. It is not made by or connected with Unity Technologies, and it does not open Unity projects.

## Open the editor

You need [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang (LLVM 22 or newer) and a graphics driver with Vulkan. Also:

- **Windows:** the Visual Studio 2022 Build Tools with the C++ tools and the Windows SDK.
- **Linux:** the X11 development packages (`libx11-dev libxcursor-dev libxrandr-dev libxinerama-dev libxi-dev libxext-dev`).
- **macOS, Apple chip:** `brew install vulkan-loader molten-vk`, and `DYLD_FALLBACK_LIBRARY_PATH="$(brew --prefix)/lib"` in front of the command that opens the editor.

Build the tool once, then let it build and open the editor. On Linux and macOS its name is `bin/bengine`, without `.exe`:

```powershell
blood build bengine.main -o bin/bengine.exe --release
```

```powershell
.\bin\bengine.exe editor
```

The same editor as a page in your browser (Chrome or Edge), served to this computer only:

```powershell
.\bin\bengine.exe editor --web --open
```

In the browser, projects stay inside the browser on your computer. They cannot be downloaded yet.

## What the editor does now

- **Projects:** make, open, import, rename, copy, search, sort and remove them. New ones start empty, for 3D or for 2D.
- **3D view:** fly with the right mouse button and WASD, turn with the middle one, zoom with the wheel, jump to a side with the keys of the number pad or the axes in the corner.
- **2D view:** rulers, grid, and the frame that the game's window will show.
- **Files:** a tree with search, sorting and favorites. Make, rename, move, copy and delete; on a computer, deleted files go to the recycle bin.
- **Inspector:** shows the chosen file, with a preview of pictures.
- **Settings:** dark and light themes, colors, text size, every shortcut, and the project's settings.
- **Window:** docks that you drag to another place and size, saved layouts, a command palette (Ctrl+Shift+P), full screen, and narrow windows down to the width of a phone.

## Where it was tested

| | How |
| --- | --- |
| Windows 11 | By hand with NVIDIA and Intel graphics, and by automatic tests with a software driver |
| Linux, x64 and ARM | Automatic tests only, with a software driver and no real screen |
| macOS, Apple chip | Automatic tests only, on a virtual Mac |
| Chrome, Edge | By hand and by automatic tests on Windows; Chrome also by automatic tests on Linux |
| Firefox, Safari, phones | Not tried. A browser needs WebGPU; the plan is to add WebGL 2 for the others. |

## Make a web game today

The tool `bengine` makes, checks, plays and exports 3D and 2D games from text files. Play a sample (PowerShell, from this folder):

```powershell
.\bin\bengine.exe --dir games/drone-arena preview --open
```

```powershell
.\bin\bengine.exe --dir games/slime-hop preview --open
```

Press Ctrl+C in the terminal to stop. Make your own:

```powershell
.\bin\bengine.exe --dir games new my-game
```

Add `-t platformer` for a 2D platformer or `-t blank` for an empty world. The default is a first-person shooter.

Then open the new folder in Claude Code and say what you want. The folder holds its own instructions for the AI (`CLAUDE.md` and `AGENTS.md`), its own copy of the engine, and a `bengine.cmd` that runs the tool. Leave the preview open beside it: every saved change shows up by itself. If you move this folder, point each game at the new place with `bin\bengine.exe --dir GAME_FOLDER upgrade`.

| Command | What it does |
| --- | --- |
| `editor` | Opens the editor; `--web` serves it to your browser. |
| `new NAME` | Makes a game. |
| `preview` | Plays it in the browser and updates when files change. |
| `check` | Finds mistakes in the code, the scene and the assets. |
| `sim` | Plays without a picture and prints what happened. |
| `shot` | Saves a picture after a number of steps. |
| `scene list`, `get`, `set`, `add`, `rm` | Reads and changes the level. A change that would break it is refused. |
| `export web` | Makes `dist/web`, a folder to upload to any web host. `--single` makes one `.html` file that opens with a double-click. |
| `describe scene`, `api`, `input` | Explains every setting, every function and the input scripts. |
| `upgrade` | Gives an older game this version of the engine. |
| `doctor` | Checks that Blood and a browser are installed. |

`--json` works with every command, for tools. `bengine COMMAND --help` shows the options.

These games have shadows, glow, lamps, fog, `.glb` models without moving skeletons, sprites, simple physics, built-in sounds, on-screen text and touch control. They cannot play sound files, save progress or play online, and they export only to the web. The editor does not open them; its own way of making games arrives with stages 2 to 8 and will replace this one.

## Folders

| Folder | What is in it |
| --- | --- |
| `apps/` | The editor as a program for computers (`desktop`) and for browsers (`web`). |
| `editor/` | The editor itself. |
| `gui/`, `gfx/` | Our own buttons, lists and text; and drawing with Vulkan and WebGPU. |
| `assets/` | Fonts, icons, shaders and license texts that the editor needs. |
| `host/` | The page for browsers, and GLFW, which opens windows on computers. |
| `engine/`, `templates/`, `games/` | The engine behind today's web games, what `new` copies, and two samples. |
| `cli/` | The `bengine` tool. |
| `tests/`, `tools/` | Pictures that the editor must match, and scripts for tests and for installing tools. |
| `feasibility/` | Small programs that [prove what Blood can do](docs/FEASIBILITY.md) on each system. |

[AGENTS.md](AGENTS.md) explains how to work on the engine itself.

## License

MIT, see [LICENSE](LICENSE). [THIRD_PARTY.md](THIRD_PARTY.md) lists the work of others.
