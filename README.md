# J Engine

A small 3D and 2D game engine. Games are written in the [Blood](https://github.com/anomalyco/blood) language, and one command-line tool, `bengine`, does all the work: making a game, checking it, playing it, taking pictures of it and exporting it. It is made so that Claude Code and other AI coding tools can do everything from a terminal.

Version 0.1.0, an early version. It exports to the **web**. Exporting to Windows, macOS, Linux, Android and iOS is planned and does not work yet.

The engine is being rebuilt on Vulkan, WebGPU and the Box3D physics library. [docs/FEASIBILITY.md](docs/FEASIBILITY.md) shows what has been proven so far and on which systems.

## Build the tool

You need [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) and Clang (LLVM).

```powershell
blood build bengine.main -o bin/bengine.exe --release
```

## Try it

Play a sample game in your browser (PowerShell, from this folder):

```powershell
.\bin\bengine.exe --dir games/drone-arena preview --open
```

```powershell
.\bin\bengine.exe --dir games/slime-hop preview --open
```

Press Ctrl+C in the terminal to stop.

## Make a game

```powershell
.\bin\bengine.exe --dir games new my-game
```

Add `-t platformer` for a 2D platformer or `-t blank` for an empty world. The default is a first-person shooter.

Then open the new folder in Claude Code and say what you want. The folder holds its own instructions for the AI (`CLAUDE.md` and `AGENTS.md`), its own copy of the engine, and a `bengine.cmd` that runs the tool. Leave the preview open beside it: every saved change shows up by itself.

If you move this folder, point each game at the new place with `bin\bengine.exe --dir GAME_FOLDER upgrade`.

## Commands

| Command | What it does |
| --- | --- |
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

## What it can do

- **Looks:** stylized, realistic or retro. It is one setting, so the same game can be shown in all three.
- **3D picture:** sun shadows, soft contact shadows, glow, up to 8 lamps at once, fog, sky with clouds, ten built-in surfaces, `.glb` models with textures, see-through things.
- **2D picture:** sprites from image files, frame animation, tiling, mirroring, layers.
- **Player control:** first person, third person, platformer, top-down, or none.
- **Physics:** walls, slopes, stairs, balls that roll and bounce, moving platforms, rays for shooting, and enemies that walk round obstacles.
- **Also:** on-screen text and bars, eleven built-in sounds, camera shake, sparks, touch controls on phones, and a picture that lowers its own resolution when the graphics chip is too slow.

## What it cannot do yet

- Export to anything but the web. A web export opens in a browser on any system.
- Play characters with moving skeletons, or your own sound files.
- Exact collision for models and cones: a model collides as its box, and a cone as a cylinder.
- Draw more than 8192 things or 480 different groups of things at once. Only the 8 nearest lamps give light.
- Play online with others, or save progress.

It has been tested in Chrome on Windows. Firefox, Safari and real phones have not been tried.

## Needs

- Blood 0.0.28
- Chrome or Edge, for `shot`

## Folders

| Folder | What is in it |
| --- | --- |
| `bin/` | The tool. |
| `engine/` | The engine, written in Blood. |
| `cli/` | The tool's code, written in Blood. |
| `host/web/` | The page, the renderer and the input code for browsers. |
| `templates/` | What `new` copies. |
| `games/` | Two sample games. |
| `docs/FRAME.md` | How the engine hands a picture to a renderer. |
| `feasibility/` | Small programs that prove what Blood can do on each system. |
| `tools/` | Installs the exact Blood version, for automatic tests. |

`AGENTS.md` explains how to work on the engine itself.

## Licence

MIT, see [LICENSE](LICENSE). Code from other projects is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
