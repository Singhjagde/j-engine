# J Engine

A free game engine with an editor modeled on the layout and way of working of [Unity](https://unity.com), written in the [Blood](https://github.com/anomalyco/blood) language. The editor runs as a program on a computer and as a page in a browser. Everything can also be done from a terminal, so that Claude Code and other AI coding tools can work with it.

![A small 2D game running in the editor at night: a hero in a red shirt jumps and knocks a crate over, under a lantern and the moon. Around the game are the Hierarchy, the Tile Palette, the Animation window and the Inspector](docs/plan/editor-0.5.0.png)

| Stage | What you can do after it | |
| --- | --- | --- |
| 1. The editor window | Open it, look around and make a project | done |
| 2. Building a scene | Put a scene together with the mouse, and play it | done |
| 3. Scripts in Blood | Write a script and see the change at once | done |
| 4. 3D worlds | Models, sky, effects and better light. Materials, lights, shadows and physics work already | begun |
| 5. 2D | Sprites, tile maps, 2D physics and lights | done |
| 6. Animation, sound and game menus | | |
| 7. Easy mode | Make a game from ready-made parts, without code | |
| 8. Build and share | Web, Windows, Linux, Mac, Android, iPhone | |
| 9. Prove it | Whole games, a manual, version 1.0 | |

The full list is in [docs/plan](docs/plan/index.html). What belongs to a later stage is gray in the editor and says so. The editor cannot export games yet. Until then, the command-line tool `bengine` [makes web games from text files](#make-a-web-game-today).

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

- **Projects:** make, open, rename, copy, search and mark them. New ones start with a 3D scene, a 2D scene or a physics sample.
- **Scenes:** objects with components, kept in order in the Hierarchy. Make cubes, balls, lights, cameras and more from the GameObject menu, and put objects inside others.
- **Scene view:** move, turn, scale and stretch with the mouse, with snapping to a grid. Fly with the right button and WASD, press F to look at what you chose, and switch to 2D.
- **Inspector:** every value of an object and its components. Change several objects at once, copy components, and type sums such as `2*3`.
- **Prefabs:** drag an object into the Project window to keep it as a prefab. Copies follow their prefab, and what a copy has of its own is bold and can be applied or taken back. Prefabs can hold other prefabs.
- **Play:** the Game window shows what the cameras see, while physics moves things. When you stop, the scene is as before.
- **Scripts:** write how an object behaves in the Blood language, and add it like any other component. Its fields show in the Inspector, mistakes show in the Console with their line, and a changed script is ready in a second or two. The [scripting guide](docs/SCRIPTING.md) has examples and everything that scripts can do. Scripts run in the program for computers, not in the browser yet.
- **2D games:** sprites with sorting layers, masks and stretching borders, and pixels that stay sharp. The Sprite Editor cuts a sheet into sprites by itself, by size or by hand.
- **Tilemaps:** paint levels with the Tile Palette: brush, box, fill, eraser and picker, on squares, hexagons or diamonds. Rule tiles choose the right edge by themselves, and tiles can move.
- **2D physics and light:** boxes, circles, capsules, drawn shapes and whole tilemaps as colliders, joints, platforms that let you jump through, and lights that throw shadows.
- **Animation from pictures:** drag several pictures into the scene, or arrange them in the Animation window. Scripts start and change animations.
- **Input:** keyboard, mouse and gamepad, with names such as Jump that people can give other keys.
- **Data files:** describe an item, an enemy or a level once, and fill in as many files of it as you like.
- **Profiler:** shows what each frame costs, down to the single function of a script.
- **Materials, lights and shadows:** sun, lamps and spotlights with soft shadows; materials with color, pictures, metal and glow.
- **Project window:** folders and files with search. Files that get another name or place keep their links.
- **Undo** for everything in a scene, with a list of steps.
- **Window:** tabs that you drag to another place or let float, saved layouts, a dark and a light theme, every shortcut can change, and windows down to the width of a phone.

Not there yet: 3D models from files, terrain, sound, animation of anything but pictures, menus for games, and building games. Buttons for them are gray.

## Work with an AI, or from a terminal

Every project holds its own instructions for AI tools (`AGENTS.md`). Open its folder in Claude Code and say what you want, or use the commands yourself. They work while the editor is open, which then shows the changed scene:

```powershell
bengine new "Ball Run" --template 3d
```

```powershell
bengine scene add Sphere name=Ball "position=[0,3,0]" Rigidbody
```

```powershell
bengine play "hold D 1" --objects --shot ball.png
```

The first one makes a project in the folder where you are, and the others belong into the project's folder. `play` runs the game without a window, presses the keys, prints the Console and where everything is, and saves a picture. `bengine use` does one step after the other, such as cutting pictures into sprites and painting tiles; `bengine describe steps` lists them. `bengine check` finds mistakes, and `bengine describe components` explains what there is. Put the `bin` folder into your PATH, or write the whole path of `bengine.exe`.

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

These games have shadows, glow, lamps, fog, `.glb` models without moving skeletons, sprites, simple physics, built-in sounds, on-screen text and touch control. They cannot play sound files, save progress or play online, and they export only to the web. The editor does not open them; its own way of making games grows with every stage and will replace this one.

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
