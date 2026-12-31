# Working on J Engine itself

This folder is the engine. To work on a game, go to its folder and read the `AGENTS.md` there.

The engine and the tool are written in Blood 0.0.28. The language guide comes with Blood: `share/blood/skill/SKILL.md` in its install folder. Read it before editing `.blood` files.

## The parts

- `engine/`: scene loading, physics, player control, the frame. It has no browser code and draws nothing.
- `host/web/`: `engine.js` runs the loop, input, sound and live reload; `render.js` draws the frame with WebGL2. The layout between them and the engine is in `docs/FRAME.md`.
- `cli/`: the `bengine` tool. `main.blood` holds the commands, and the other files are named after what they do.
- `templates/`: `shared/` goes into every game, plus one of `shooter`, `platformer` and `blank`.
- `games/`: sample games, made by the tool. Do not edit them by hand; change the template and make them again.

## After a change

```
blood test
blood check
blood lint
blood build bengine.main -o bin/bengine.exe --release
```

- Stop every running `bengine` first, because Windows locks the file.
- The tool reads `engine/`, `host/` and `templates/` when it runs, so only changes in `cli/` or `engine/` need a rebuild. (`check` and `scene` use the engine code inside the tool.)
- Existing games keep their own copy of the engine. Run `bengine upgrade` in them.
- Lint still lists some fallbacks and clean-up steps that ignore errors on purpose. Look at new ones.

Then try it for real: make a game in a temporary folder and run `check`, `sim`, `shot` and `export web --single`. Open the picture and look at it.

## Rules that keep it working

- A step must be deterministic. The browser and `sim` must give the same numbers, so the engine uses no clock, and random numbers come only from `World.random`.
- A new scene key needs three things: its entry in `engine/fields.blood` (which feeds `describe scene` and the unknown-key check), its reading code in `engine/scene.blood`, and a test.
- Error messages say what is wrong, where, and what to do next.
- Text shown by `describe api` comes from the `///` comments in `engine/`, so write them for someone making a game.
