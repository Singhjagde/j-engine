# The frame

The engine does not draw. `World.write_frame` (in `engine/frame.blood`) writes one picture as a flat list of 32-bit floats, and a host draws it. The web host is `host/web/render.js`. A Windows or Android host would read the same list.

If you change this layout, raise `LAYOUT` in `engine/frame.blood` and in `host/web/engine.js`. The host refuses a game whose number differs.

Matrices are column-major and use OpenGL depth, from -1 to 1. Colours are linear.

## Header, 0 to 95

| Slot | Meaning |
| --- | --- |
| 0-15 | View matrix |
| 16-31 | Projection matrix |
| 32-47 | Sun shadow matrix |
| 48-50 | Camera position |
| 51 | Time in seconds |
| 52-54 | Sun direction |
| 55 | Sun strength |
| 56-58 | Sun colour |
| 59 | 1 if the sun casts shadows |
| 60-62 | Sky colour at the top |
| 63 | Fog thickness |
| 64-66 | Sky colour at the horizon |
| 67 | Look: 0 stylized, 1 realistic, 2 retro |
| 68-70 | Colour of light from below |
| 71 | 1 in 2D |
| 72-74 | Camera right |
| 75 | Half the view's width at distance 1 (in 2D, half its width in units) |
| 76-78 | Camera up |
| 79 | Half the view's height at distance 1 (in 2D, half its height in units) |
| 80-82 | Camera forward |
| 83 | Exposure |
| 84 | Number of lamps |
| 85 | Number of instances |
| 86 | Number of batches |
| 87 | `LAYOUT` |
| 88-95 | Unused |

## Lamps, 96 to 159

Eight lamps of 8 floats: position (3), range, colour times strength (3), unused.

## Batches, 160 to 2079

Up to 480 batches of 4 floats: mesh, first instance, number of instances, `group * 256 + image`.

- **Mesh:** 0 box, 1 sphere, 2 cylinder, 3 cone, 4 capsule, 5 quad, and 6 and up are the scene's models in order. Every shape fits in a cube of size 1.
- **Group:** 0 solid things, 1 see-through things and everything in 2D, 2 things held by the player. Draw them in the order given.
- **Image:** 0 for none, otherwise the scene's images in order, starting at 1.

## Instances, from 2080

24 floats each.

| Slot | Meaning |
| --- | --- |
| 0-11 | Three rows of the object's matrix, with the position in slots 3, 7 and 11 |
| 12-15 | Colour and opacity |
| 16 | Metal, 0 to 1 |
| 17 | Roughness, 0 to 1 |
| 18 | Glow |
| 19 | Surface: 0 plain, 1 checker, 2 grid, 3 brick, 4 planks, 5 stone, 6 metal, 7 grass, 8 tiles, 9 stripes |
| 20-22 | Size, so surfaces keep the same scale on big and small things |
| 23 | `mirrored + frame * 2 + frames * 1024 + tiled * 1048576` |

## The other calls

`templates/shared/game/glue.blood` exports them. Text goes in and out as UTF-8 bytes, and functions that write text return its full length.

| Export | What it does |
| --- | --- |
| `be_problems(scene, out)` | Writes the scene's mistakes as a JSON list. |
| `be_open(scene)` | Starts a game and returns its handle. |
| `be_tick(game, held, look_x, look_y)` | Plays one step of 1/60 second. |
| `be_frame(game, alpha, aspect, out)` | Writes the frame. `alpha` is how far the picture is between the last two steps. |
| `be_overlay(game, out)` | Writes on-screen text and new sounds as JSON. |
| `be_report(game, all, out)` | Writes the game's state as JSON. |
| `be_script(game, text, out)` | Loads an input script. Writes an error, or returns 0. |
| `be_close(game)` | Ends the game. |
