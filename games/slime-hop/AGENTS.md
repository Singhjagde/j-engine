# Working on this game

This is a game made with J Engine. Game code is written in the Blood language, and the level is data in `scene.json`.

Run every command from this folder. In PowerShell use `.\bengine.cmd`, and in a POSIX shell use `sh bengine.sh`.

`doctor` prints the path of the Blood language guide. Read it before writing more than a few lines of Blood.

## The files

| File | What it is |
| --- | --- |
| `scene.json` | The level: look, sky, player, prefabs, entities, and numbers under `data`. No compiling needed. |
| `game/game.blood` | The rules: `State`, `start(mut w)` and `update(mut w, mut s)`. |
| `assets/` | Images (`.png`, `.jpg`, `.webp`, `.svg`) and models (`.glb`). |
| `engine/`, `game/glue.blood`, `game/sim.blood` | The engine. Do not edit these; `bengine upgrade` replaces them. |
| `build/`, `dist/` | Made by the tool. Safe to delete. |

## How to work

1. Learn what exists: `describe scene` (every key), `describe api` (every function and type), `describe input` (input scripts).
2. Change `scene.json` by hand or with `scene set`, `scene add` and `scene rm`. Change rules in `game/game.blood`.
3. `check` finds mistakes in the code, the scene and the assets, and says where they are.
4. Prove that it works. `sim` plays the game without a picture and prints positions, watches and on-screen text. The same input always gives the same result.
5. Look at it. `shot` saves a picture. Open the picture and check it before saying that something looks right.

```
.\bengine.cmd check --json
.\bengine.cmd sim --steps 180 --input "forward:60 jump fire:30" --json
.\bengine.cmd shot --steps 120 --input "forward:60 look:45,0:20" --out build/a.png
.\bengine.cmd scene set player.speed=8 'entity:crate-a.pos=[2,0.75,0]' sky.fog=0
.\bengine.cmd scene add id=crate-z prefab=crate 'pos=[0,3,0]'
.\bengine.cmd preview --open
.\bengine.cmd export web
```

`--json` works with every command and prints one object: `{"ok":true,"data":...}` or `{"ok":false,"error":...,"hint":...}`. The exit code is 0 only when all is well.

## Things that are easy to get wrong

- Y is up and -Z is forward. One unit is one meter. `pos` is an entity's center, but the player's `pos` is at the feet.
- `size` is the full width, height and depth.
- Only `body: "solid"` stops the player. `ghost` things can be touched (`w.touching(i)`) but not bumped into.
- `w.chase(i, target, speed)` walks an enemy toward something and round obstacles. The entity needs `body: "walker"`, and the call goes in every `update`.
- Entity indexes change between steps. Keep a `uid` in your `State` and look it up with `w.find_uid`.
- `w.remove(i)` hides the entity at once and frees it after the step, so it is safe inside a loop.
- On-screen text (`w.text`, `w.bar`) lasts one step. Draw it on every `update`.
- Call `w.watch("name", value)` for anything you want to read back from `sim` and `shot`.
- Put numbers you may want to tune in `data`, and read them with `w.number("name", fallback)`.
- Blood strings use `"$name"` and `"${expression}"`. Assign with `=`, and declare with `let` (never `let mut`). There is no `+` for text.
- `blood check` errors name the exact fix. Fix the first one and run `check` again.

## Limits

- Models collide as boxes, balls as spheres and cones as cylinders. Models with moving skeletons do not animate.
- Sounds are the built-in ones that `w.sound` lists. There are no sound files.
- At most 8192 things and 480 groups of alike things are drawn, and the 8 nearest lamps give light.
- `export` makes web games only. Say so if someone asks for a Windows or Android app.
