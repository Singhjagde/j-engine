# Working on J Engine itself

This folder is the engine. To work on a game, go to its folder and read the `AGENTS.md` there.

J Engine is written in Blood 0.0.28. The language guide comes with Blood: `share/blood/skill/SKILL.md` in its install folder. Read it before editing `.blood` files.

## The parts

The editor. Each part uses only those below it.

- `apps/desktop/` and `apps/web/` with `host/page/`: the hosts. They open the window or the page, pass on input, and read and write files.
- `editor/`: everything that people and programs use. `app.blood` holds the state, `window.blood` the window and its menus, `hub.blood` the list of projects, `acts.blood` every command with its shortcut, `commands.blood` what they do, and `book.blood` every setting. `doc.blood` is the open scene with its undo, `prefabs.blood` the prefabs. The windows are `tree.blood` (Hierarchy), `sceneview.blood`, `gameview.blood`, `inspector.blood`, `files.blood` (Project) and `consolewin.blood`. For 2D games, `spritewin.blood` cuts pictures into sprites, `palettewin.blood` with `palette.blood` paints tiles, and `clipwin.blood` with `clips.blood` makes animations; `flat.blood` gives a game what it needs of them. `scripts.blood` lets Blood compile the scripts of a project, `play.blood` runs the game, and `profiler.blood` shows what it costs. `robot.blood` uses the editor from written steps, and `orders.blood` holds the steps that change scenes by words, with those for 2D in `flatorders.blood`.
- `play/`: runs a scene as a game; `physics/` moves its bodies and `physics2d/` those of 2D games, which `bodies2d.blood` makes from the scene. `animate.blood` lets the pictures of clips follow each other. `source.blood` reads scripts, `scripts.blood` calls them, and `ask.blood` and `ask2d.blood` hold all that they can do. A game with scripts is a program of its own, and `talk.blood` is what it and the editor tell each other. `show/` turns a scene into what the renderer draws.
- `render/`: the 3D renderer: materials, lights, shadows, the grid and the handles.
- `scene/`: objects, components, prefabs, undo, and the files they are kept in. `table.blood` lists every component with its fields. `tiles.blood` and `brush.blood` know the cells of tilemaps, `pictures.blood` the sprites of a sheet.
- `gui/`: our own toolkit. Each frame describes the whole window again; `layout.blood` works out the places, `widgets.blood` and `menu.blood` hold the buttons, lists, menus and dialogs, `font.blood` draws the letters.
- `gfx/`: drawing commands. `gfx/vulkan/` carries them out on computers and `host/page/gpu.js` in browsers.
- `pack/`: puts `assets/` into the one file `jengine.pack`. `host/glfw/`: opens windows on computers.

Today's web games, which the editor will replace stage by stage.

- `engine/`: scene loading, physics, player control, the frame. It has no browser code and draws nothing.
- `host/web/`: `engine.js` runs the loop, input, sound and live reload; `render.js` draws the frame with WebGL 2. The layout between them and the engine is in `docs/FRAME.md`.
- `templates/`: `shared/` goes into every game, plus one of `shooter`, `platformer` and `blank`.
- `games/`: sample games, made by the tool. Do not edit them by hand; change the template and make them again.

Both: `cli/` is the `bengine` tool; `projects.blood` holds what it does with projects of the editor. `main.blood` holds the commands, and the other files are named after what they do.

## After a change

```
blood test
blood check
blood lint
blood build bengine.main -o bin/bengine.exe --release
```

After a change to the editor or anything below it, also:

```
bin/bengine.exe editor --build
bin/bengine.exe editor --web --build
node tools/pictures_test.mjs --desktop "bin/J Engine.exe" --page bin/web
node tools/page_test.mjs
node tools/scripts_test.mjs "bin/J Engine.exe"
node tools/tool_test.mjs bin/bengine.exe
```

- Stop every running `bengine` and J Engine first, because Windows locks the files.
- `pictures_test` compares the editor with `tests/pictures`. When the look changes on purpose, run it with `--make`, look at every new picture, and commit them.
- `scripts_test` plays the small game in `tests/scripts` and compiles every example of `docs/SCRIPTING.md`. After a change in `play/ask.blood` or `play/ask2d.blood`, run `node tools/guide.mjs`, which writes the list of functions in that guide.
- `page_test --window` also checks the locked mouse and the full screen, which a hidden browser refuses. `--software` draws without a graphics card.
- After a change in `gfx/vulkan/`, run `tools/vulkan_check.sh blood test gfx/vulkan --show-output`. It needs Vulkan's validation layers and must stay quiet.
- After a change to a shader (`assets/shaders/*.wgsl`), run `tools/shaders.sh`. `tools/install_naga.sh` fetches what it needs.
- The tool reads `engine/`, `host/` and `templates/` when it runs, so for web games only changes in `cli/` or `engine/` need a rebuild. Existing games keep their own copy of the engine: run `bengine upgrade` in them.
- Lint still lists some fallbacks and clean-up steps that ignore errors on purpose. Look at new ones.

Then try it for real. For the web games, make a game in a temporary folder and run `check`, `sim`, `shot` and `export web --single`. For the editor, use it from written steps, without a window and without touching any file, and look at the picture:

```
"bin/J Engine.exe" --hidden --memory --step 'click "New project"' --step 'type My Game' --step 'key Enter' --step 'wait 0.5' --shot a.png
```

`--step help` lists the steps.

## Rules that keep it working

- Draw only through `gfx`, so that Vulkan and WebGPU show the same.
- `editor/` and what is below it never ask for the time, the files, the clipboard or the window by themselves. The host gives them, files through `editor.Desk`. Every host's files follow the same rules, and `editor.desk_problem` tests them.
- What belongs to a later stage is shown gray, with `later(stage)` as its hint. Never show a button that looks alive and does nothing.
- The editor must work at any text size and down to a window 400 points wide. `App.room()` tells how much fits beside each other.
- Icons are our own drawings: 16 x 16, white, in `assets/icons`. Fonts and everything else that is not ours need a license text in `assets/licenses` and a line in `THIRD_PARTY.md`.
- Names of pop-ups count only inside the area where `ui.key` was called, so ask for the key once and keep it.
- People undo everything they do in a scene. `App.acting` names the step; `App.frame` ends it when no mouse button is down.
- A new component or field is a line in `scene/table.blood`, the code that uses it, and a test. Without the code it stays gray, with its stage.
- Something new that scripts can do is a function in `play/ask.blood` or `play/ask2d.blood` with a comment for people who make games, and a test in `play/script_tests.blood`. The program of a game is compiled from the code in `jengine.pack`, so build the editor again before trying it.
- Both ends of `play/talk.blood` read and write the same things in the same order. What a game gets or tells more needs a line on both sides.
- A step of a game must be deterministic. The browser and `sim` must give the same numbers, so the engine uses no clock, and random numbers come only from `World.random`.
- A new scene key needs three things: its entry in `engine/fields.blood` (which feeds `describe scene` and the unknown-key check), its reading code in `engine/scene.blood`, and a test.
- The version number stands in `cli/main.blood`, `editor/project.blood` and `apps/desktop/package.blood`. A test keeps them equal.

## Style

- `blood guide style` and `blood guide naming` hold for the code. JavaScript has no semicolons, two spaces and no packages from npm.
- Names are short, plain words. A comment says why, or what a name cannot say, in full sentences.
- Messages say what is wrong, where, and what to do next. Words on the screen are plain American English.
- Text shown by `describe api` comes from the `///` comments in `engine/`, so write them for someone making a game.
