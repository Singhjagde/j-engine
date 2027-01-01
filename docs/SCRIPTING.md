# Scripts in J Engine

A script says how an object behaves. It is a file in the language [Blood](https://github.com/anomalyco/blood), somewhere in the `Assets` folder of a project. This guide shows how scripts are built and lists everything they can do.

J Engine compiles scripts by itself when they change, and needs Blood on the computer for that. Mistakes show in the Console with their file and line; a double-click opens the place. Scripts run in J Engine for computers, not yet in the browser.

## The first script

Make one with **Assets > Create > Blood Script**, or with **Add Component > New Script** on an object. A file `Spinner.blood` holds a struct `Spinner`, which becomes a component with that name:

```blood
namespace game

/// Turns what it is on.
pub struct Spinner {
    /// Degrees in a second.
    // range 0 720
    speed: f64 = 90.0
}

pub fn Spinner.update(mut me: Spinner, mut g: play.Game) {
    g.rotate(play.vec3(0.0, me.speed * g.delta_time(), 0.0))
}
```

- `me` is the script with its own values. They are different on every object.
- `g` is the game: everything a script does goes through it.
- Each script file starts with `namespace game`, and its struct has the name of the file.

## Fields in the Inspector

Every field of the struct shows in the Inspector, where each object can have other values. Give numbers, texts and ticks a start value.

| Type | In the Inspector |
| --- | --- |
| `f64`, `f32`, `i64`, `u64`, `u32` and so on | a number |
| `bool` | a tick |
| `str` | text |
| `math.DVec3` | X, Y and Z |
| `play.Color` | a color |
| `play.GameObject` | an object of the scene, `play.NONE` until somebody chooses one |
| `play.Prefab`, `play.Material`, `play.Mesh`, `play.Texture`, `play.Sprite`, `play.AnimationClip`, `play.Tile`, `play.AudioClip`, `play.TextAsset` | a file of the project |
| an `enum` of the same file, with plain names only | one of its names |
| a type of data, such as `Item` | a file with this data |
| `Vec<…>` of the types above | a list |
| anything else | nothing; the script keeps it for itself and needs a start value |

Comments above a field say more: `/// Meters in a second.` is its hint, `// range 0 10` makes a slider, `// group Movement` starts a group, and `// hidden` keeps the field out of the Inspector.

## When functions are called

Write only those that you need. All of them begin with `mut me: NAME, mut g: play.Game`.

| Function | When |
| --- | --- |
| `awake`, `start` | once, before the first `update`; every `awake` comes before the first `start` |
| `update`, `late_update` | once in every frame |
| `fixed_update` | 50 times a second, before physics; push bodies here |
| `on_enable`, `on_disable`, `on_destroy` | when the script or its object is switched on or off, or goes away |
| `on_collision_enter`, `on_collision_stay`, `on_collision_exit` | when the object bumps into another one |
| `on_trigger_enter`, `on_trigger_stay`, `on_trigger_exit` | when something is inside a collider with **Is Trigger** |
| `on_joint_break` | when a joint of the object breaks |
| the same names with `_2d` at the end, such as `on_collision_enter_2d` and `on_trigger_enter_2d` | the same for 2D colliders and 2D joints |
| `on_mouse_down`, `on_mouse_up`, `on_mouse_enter`, `on_mouse_exit`, `on_mouse_over` | for the mouse on the object's collider |

Those about collisions and triggers can take the other object as one more value, or a `play.Collision` with the place and the speed:

```blood
namespace game

/// Breaks when something hits it hard, and leaves pieces.
pub struct Crate {
    strength: f64 = 4.0
    pieces: play.Prefab
}

pub fn Crate.on_collision_enter(mut me: Crate, mut g: play.Game, hit: play.Collision) {
    if hit.speed < me.strength { return }
    g.log("${g.name(hit.object)} broke ${g.name()}")
    let at = g.position()
    let _ = g.instantiate(me.pieces, at)
    g.destroy()
}
```

Most functions of `g` end with an object that may be left out. Then they mean the object that the script is on: `g.position()` is its own place, and `g.position(other)` that of another.

## Moving, jumping and the camera

```blood
namespace game

/// Walks with the arrow keys or W A S D, and jumps with the space bar.
/// Put it on an object with a Character Controller.
pub struct Walker {
    speed: f64 = 5.0
    jump: f64 = 6.0
    camera: play.GameObject
    // hidden
    fall: f64 = 0.0
}

pub fn Walker.update(mut me: Walker, mut g: play.Game) {
    if g.is_grounded() { me.fall = if g.get_button_down("Jump") { me.jump } else { -1.0 } } else { me.fall -= 9.81 * g.delta_time() }
    let way = g.transform_direction(play.vec3(g.get_axis("Horizontal"), 0.0, g.get_axis("Vertical"))).scale(me.speed)
    let _ = g.move_character(way.add(play.vec3(0.0, me.fall, 0.0)).scale(g.delta_time()))
}

/// The camera moves last, when everybody stands where they belong.
pub fn Walker.late_update(mut me: Walker, mut g: play.Game) {
    if !g.exists(me.camera) { return }
    let at = g.position()
    g.set_position(at.add(play.vec3(0.0, 2.5, -6.0)), me.camera)
    g.look_at(at, me.camera)
}
```

Multiply speeds with `g.delta_time()`, so that the game is as fast on every computer. Change the place of an object with a Rigidbody through forces or its velocity, not through `set_position`.

## 2D games

In a 2D project, x goes to the right and y up, and z only says what lies in front. This one runs, jumps, turns to where it goes and plays its animations:

```blood
namespace game

/// Runs and jumps. Put it on a sprite with a Rigidbody 2D that has its rotation frozen, a Capsule
/// Collider 2D, and an Animation with the clips Idle, Run and Jump.
pub struct Runner {
    speed: f64 = 6.0
    jump: f64 = 7.0
    /// How far its feet are below its middle, in meters.
    feet: f64 = 0.5
}

pub fn Runner.update(mut me: Runner, mut g: play.Game) {
    let way = g.get_axis_raw("Horizontal")
    let fall = g.linear_velocity().y
    // Somebody stands when there is anything but themself under their feet.
    let own = g.game_object()
    let below = g.overlap_circle(g.position().add(play.vec3(0.0, -me.feet, 0.0)), 0.1)
    let stands = below.any({ o => o != own }) && fall < 0.1
    if stands && g.get_button_down("Jump") { fall = me.jump }
    g.set_linear_velocity(play.vec3(way * me.speed, fall, 0.0))
    if way != 0.0 { g.set_flip(way < 0.0) }
    g.play_animation(if !stands { "Jump" } else if way != 0.0 { "Run" } else { "Idle" })
}
```

`g.play_animation("Run")` takes the names of the clips on the object, and a clip that plays already just goes on. The Animation window (Ctrl+6) makes clips; several sprites that are dropped into the scene together become an object that plays one.

Scripts can read and change tilemaps. This one digs with the mouse:

```blood
namespace game

/// Takes tiles away where people click, and puts new ones with the right button.
/// Put it on the object with the Tilemap.
pub struct Digger {
    block: play.Tile
}

pub fn Digger.update(mut me: Digger, mut g: play.Game) {
    let mouse = g.mouse_position()
    let cell = g.world_to_cell(g.screen_to_world_point(mouse))
    if g.get_mouse_button_down(0) && g.has_tile(cell) { g.set_tile(cell, play.Tile {}) }
    if g.get_mouse_button_down(1) && !g.has_tile(cell) { g.set_tile(cell, me.block) }
}
```

2D physics is a world of its own: a Rigidbody 2D only meets 2D colliders, and `g.raycast_2d`, `g.overlap_circle` and the others only find those. `g.add_force`, `g.linear_velocity` and `g.set_linear_velocity` work with both kinds.

When a hero sticks to a wall that it jumps against, the two rub on each other. Make a file with **Assets > Create > 2D > Physics Material 2D**, set its Friction to 0, and choose it as the Material of the hero's collider.

## Keys, mouse and gamepad

`g.get_axis("Horizontal")` and `g.get_button_down("Jump")` use the names in **Edit > Project Settings > Input Manager**, where people can give them other keys. `Horizontal`, `Vertical`, `Jump`, `Fire1`, `Fire2`, `Fire3`, `Mouse X`, `Mouse Y` and `Mouse ScrollWheel` are there from the start, and the gamepad moves them too.

`g.get_key("e")` asks for one key. Names: letters and digits, `space`, `return`, `escape`, `tab`, `backspace`, `left shift`, `right shift`, `left ctrl`, `left alt`, `up`, `down`, `left`, `right`, `f1` to `f12`, `mouse 0` (left), `mouse 1` (right), `mouse 2` (middle) and `joystick button 0` to `joystick button 14`. Only the first gamepad counts.

## Timers, other scripts and scenes

```blood
namespace game

/// Makes a copy of a prefab again and again, and goes to the next scene after ten of them.
pub struct Spawner {
    enemy: play.Prefab
    every: f64 = 2.0
    next_scene: str = ""
    // hidden
    made: u64 = 0
}

pub fn Spawner.start(mut me: Spawner, mut g: play.Game) { g.invoke_repeating("spawn", 1.0, me.every) }

pub fn Spawner.spawn(mut me: Spawner, mut g: play.Game) {
    let at = g.position().add(play.vec3(g.random_range(-4.0, 4.0), 0.0, 0.0))
    let enemy = g.instantiate(me.enemy, at)
    g.send_message("take_damage", .Number(0.0), enemy)
    me.made += 1
    if me.made == 10 && !me.next_scene.is_empty() { g.load_scene(me.next_scene) }
}
```

- `g.invoke("spawn", 2.0)` calls a function of the same script later.
- `g.send_message("take_damage", .Number(5.0), other)` calls `take_damage` of every script on another object that has it. The function may take the value: `pub fn Enemy.take_damage(mut me: Enemy, mut g: play.Game, points: f64)`.
- `g.get_number("Light", "intensity", lamp)` and `g.set_number(…)` read and change fields of any component, also of scripts. `bengine describe Light` lists the fields.
- Values that stay until the next time the game runs: `g.set_pref_number("best", 12.0)` and `g.pref_number("best")`.
- Which script runs first is set in **Project Settings > Script Execution Order**, and which layers bump into each other in **Project Settings > Physics**.

## Items, enemies and levels in files

With `// data` above its struct, a script describes a type of data and is no component:

```blood
namespace game

/// Something to carry.
// data
pub struct Item {
    title: str = "Thing"
    worth: u64 = 1
    /// What stands for it in the world.
    model: play.Prefab
}
```

**Assets > Create > Data > Item** makes files of this type, which people fill in in the Inspector. Scripts use them as fields:

```blood
namespace game

/// Holds something to collect.
pub struct Chest {
    item: Item
    extra: Option<Item>
}

pub fn Chest.on_trigger_enter(mut me: Chest, mut g: play.Game, other: play.GameObject) {
    g.log("${g.name(other)} found ${me.item.title}, worth ${me.item.worth}")
    if me.extra is .Some(x) { g.log("and ${x.title}") }
    g.log("There are ${Item.all(g).len()} kinds of things")
    g.destroy()
}
```

`Item.all(g)` gives every file of the type, and `Item.named(g, "Sword")` the one with this name. For other texts, a field of the type `play.TextAsset` holds a .txt, .md, .json or .csv file, and `g.text_of(me.words)` is what it says.

## Good to know about Blood

- `let` makes a value that may change. There are no semicolons.
- `f64` and `u64` do not mix by themselves: `x.to_f64()`, `x.to_u64()`.
- Vectors use functions: `a.add(b)`, `a.sub(b)`, `a.scale(2.0)`, `a.length()`, `a.normalize_or_zero()`.
- What may be missing is an `Option`: `if g.raycast(from, way) is .Some(hit) { … }`.
- Texts take values with `$name` and `${me.coins + 1}`.
- `_` takes an answer that you do not need: `let _ = g.instantiate(me.shot, at)`.
- Asking a list for something that it does not have, or dividing by zero, ends the game. The Console says where.

`blood guide language` prints the whole language.

## Without the mouse

Programs and AIs work with the `bengine` tool, in the folder of the project:

```
bengine check                                   mistakes in scripts, scenes and files
bengine scene add Spinner to Player speed=45    put a script on an object
bengine play "hold D 1" --shot a.png            play, press keys, print the Console, save a picture
bengine describe components                     every component; also: describe Light
bengine use "slice Assets/Hero.png size=16x16" "clip Assets/Run.anim Assets/Hero.png#0-3"
bengine use "paint Tilemap Assets/Grass.tile 0,0 to 9,0" "tiles Tilemap" save
```

## Everything that scripts can do

Made from the engine's own code by `tools/guide.mjs`. An object that is left out, `play.ME`, is the one that the script is on.

### The Console

```text
g.log(text: str)
    Writes a line into the Console.
g.log_warning(text: str)
g.log_error(text: str)
```

### Time

```text
g.delta_time() -> f64
    Seconds since the last frame; inside `fixed_update`, the length of one step.
g.fixed_delta_time() -> f64
g.time_scale() -> f64
g.set_time_scale(x: f64)
    How fast time goes: 1 is normal, 0.5 slow motion, and 0 stops everything that uses `delta_time`.
g.frame_count() -> u64
```

### Keys and the mouse

```text
g.get_axis(name: str) -> f64
    From -1 to 1: `Horizontal` and `Vertical` follow the arrow keys and W A S D, `Mouse X` and `Mouse Y` the mouse.
g.get_axis_raw(name: str) -> f64
    The same without any delay: -1, 0 or 1.
g.get_key(name: str) -> bool
    Whether a key is held: `a`, `space`, `left shift`, `up`, `f1`, `mouse 0`.
g.get_key_down(name: str) -> bool
    Whether it went down in this frame.
g.get_key_up(name: str) -> bool
g.get_button(name: str) -> bool
    The same for a button of the input settings, such as `Jump` or `Fire1`.
g.get_button_down(name: str) -> bool
g.get_button_up(name: str) -> bool
g.get_mouse_button(n: u32) -> bool
    0 is the left button of the mouse, 1 the right one and 2 the middle one.
g.get_mouse_button_down(n: u32) -> bool
g.get_mouse_button_up(n: u32) -> bool
g.any_key_down() -> bool
g.input_string() -> str
    What was typed in this frame.
g.mouse_position() -> math.DVec3
    Where the mouse is in the picture, in points from the bottom left.
g.mouse_scroll() -> f64
g.lock_cursor(on: bool)
    Hides the mouse and keeps it in the window, for looking around with `Mouse X` and `Mouse Y`. Esc frees it.
g.is_cursor_locked() -> bool
g.screen_width() -> f64
    The size of the picture in points.
g.screen_height() -> f64
```

### Objects

```text
g.exists(of: play.GameObject) -> bool
    Whether an object is set and still there.
g.game_object() -> play.GameObject
    The object that the script is on.
g.name(of: play.GameObject = play.ME) -> str
g.set_name(name: str, of: play.GameObject = play.ME)
g.tag(of: play.GameObject = play.ME) -> str
g.set_tag(tag: str, of: play.GameObject = play.ME)
g.compare_tag(tag: str, of: play.GameObject = play.ME) -> bool
g.layer(of: play.GameObject = play.ME) -> u64
g.set_layer(layer: u64, of: play.GameObject = play.ME)
g.name_to_layer(name: str) -> u64
    The number of a layer with this name, for `set_layer`.
g.layer_mask(name: str) -> u32
    The bit of a layer, for `raycast` and others: `g.layer_mask("Ground")`. Add masks for several.
g.is_active(of: play.GameObject = play.ME) -> bool
    Whether the object and all its parents are active.
g.set_active(on: bool, of: play.GameObject = play.ME)
g.find(name: str) -> play.GameObject
    Finds an active object by its name, or by its path such as `House/Door`. `NONE` when there is none.
g.find_all_with_tag(tag: str) -> Vec<play.GameObject>
    Every active object with this tag, in the order of the Hierarchy.
g.find_with_tag(tag: str) -> play.GameObject
g.find_all_with(component: str) -> Vec<play.GameObject>
    Every active object with a component, such as `Light` or one of the scripts.
g.parent(of: play.GameObject = play.ME) -> play.GameObject
g.set_parent(to: play.GameObject, of: play.GameObject = play.ME)
    Puts the object into another one, or out of all with `NONE`. It stays where it is in the world.
g.children(of: play.GameObject = play.ME) -> Vec<play.GameObject>
g.child_count(of: play.GameObject = play.ME) -> u64
g.child(n: u64, of: play.GameObject = play.ME) -> play.GameObject
g.find_child(name: str, of: play.GameObject = play.ME) -> play.GameObject
    Finds an object inside this one by its name.
g.text_of(asset: play.TextAsset) -> str
    What a file with text says: a .txt, .md, .json or .csv file of the project.
g.instantiate(prefab: play.Prefab, position: math.DVec3, rotation: math.DQuat = math.DQuat.IDENTITY) -> play.GameObject
    Makes a copy of a prefab in the world.
g.instantiate_copy(of: play.GameObject, position: math.DVec3, rotation: math.DQuat = math.DQuat.IDENTITY) -> play.GameObject
    Makes a copy of an object with everything inside it.
g.create(name: str, position: math.DVec3 = math.DVec3.ZERO) -> play.GameObject
    Makes an empty object.
g.create_primitive(shape: str, position: math.DVec3 = math.DVec3.ZERO) -> play.GameObject
    Makes a `Cube`, `Sphere`, `Capsule`, `Cylinder`, `Plane` or `Quad` with a collider.
g.destroy(of: play.GameObject = play.ME, after: f64 = 0.0)
    Takes an object away at the end of this frame, or some seconds later.
```

### Where objects are

```text
g.position(of: play.GameObject = play.ME) -> math.DVec3
g.set_position(to: math.DVec3, of: play.GameObject = play.ME)
g.local_position(of: play.GameObject = play.ME) -> math.DVec3
g.set_local_position(to: math.DVec3, of: play.GameObject = play.ME)
g.rotation(of: play.GameObject = play.ME) -> math.DQuat
g.set_rotation(to: math.DQuat, of: play.GameObject = play.ME)
g.local_rotation(of: play.GameObject = play.ME) -> math.DQuat
g.set_local_rotation(to: math.DQuat, of: play.GameObject = play.ME)
g.euler_angles(of: play.GameObject = play.ME) -> math.DVec3
    The rotation as three angles in degrees.
g.set_euler_angles(to: math.DVec3, of: play.GameObject = play.ME)
g.local_euler_angles(of: play.GameObject = play.ME) -> math.DVec3
g.set_local_euler_angles(to: math.DVec3, of: play.GameObject = play.ME)
g.local_scale(of: play.GameObject = play.ME) -> math.DVec3
g.set_local_scale(to: math.DVec3, of: play.GameObject = play.ME)
g.forward(of: play.GameObject = play.ME) -> math.DVec3
    The direction that the blue, the green and the red arrow of the object point to.
g.up(of: play.GameObject = play.ME) -> math.DVec3
g.right(of: play.GameObject = play.ME) -> math.DVec3
g.translate(way: math.DVec3, of: play.GameObject = play.ME)
    Moves the object along its own arrows.
g.translate_world(way: math.DVec3, of: play.GameObject = play.ME)
    Moves it along the axes of the world.
g.rotate(angles: math.DVec3, of: play.GameObject = play.ME)
    Turns the object around its own axes, by degrees.
g.rotate_world(angles: math.DVec3, of: play.GameObject = play.ME)
g.rotate_around(point: math.DVec3, axis: math.DVec3, angle: f64, of: play.GameObject = play.ME)
    Swings the object around a line through `point`.
g.look_at(point: math.DVec3, of: play.GameObject = play.ME)
    Turns the blue arrow toward a point.
g.transform_point(p: math.DVec3, of: play.GameObject = play.ME) -> math.DVec3
    From a point seen by the object to the same point in the world, and back.
g.inverse_transform_point(p: math.DVec3, of: play.GameObject = play.ME) -> math.DVec3
g.transform_direction(v: math.DVec3, of: play.GameObject = play.ME) -> math.DVec3
g.inverse_transform_direction(v: math.DVec3, of: play.GameObject = play.ME) -> math.DVec3
play.look_rotation(way: math.DVec3, up: math.DVec3 = math.DVec3.Y) -> math.DQuat
    The rotation that looks along `way`, with the head up.
play.euler(x: f64, y: f64, z: f64) -> math.DQuat
    The rotation for three angles in degrees.
play.move_towards(a: math.DVec3, b: math.DVec3, most: f64) -> math.DVec3
    Goes from `a` toward `b` by at most `most`.
play.move_number(a: f64, b: f64, most: f64) -> f64
play.lerp(a: f64, b: f64, part: f64) -> f64
    Between `a` and `b`: 0 gives `a`, 1 gives `b`.
play.vec3(x: f64, y: f64, z: f64) -> math.DVec3
```

### Components

```text
g.has_component(name: str, of: play.GameObject = play.ME) -> bool
g.add_component(name: str, of: play.GameObject = play.ME)
g.destroy_component(name: str, of: play.GameObject = play.ME)
g.set_enabled(name: str, on: bool, of: play.GameObject = play.ME)
    Turns a component on or off.
g.is_enabled(name: str, of: play.GameObject = play.ME) -> bool
g.get(component: str, key: str, of: play.GameObject = play.ME) -> scene.Value
    Any field of any component, by the names that scene files use: `g.get("Light", "intensity")`.
g.set(component: str, key: str, value: scene.Value, of: play.GameObject = play.ME)
g.get_number(component: str, key: str, of: play.GameObject = play.ME) -> f64
g.set_number(component: str, key: str, value: f64, of: play.GameObject = play.ME)
g.get_text(component: str, key: str, of: play.GameObject = play.ME) -> str
g.set_text(component: str, key: str, value: str, of: play.GameObject = play.ME)
g.set_flag(component: str, key: str, value: bool, of: play.GameObject = play.ME)
g.set_color(c: play.Color, of: play.GameObject = play.ME)
    The color of what the object shows: its mesh, its picture or its light.
play.rgb(r: f64, g: f64, b: f64) -> play.Color
```

### Physics

```text
g.add_force(force: math.DVec3, mode: play.ForceMode = .Force, of: play.GameObject = play.ME)
    Pushes the object. It needs a Rigidbody or a Rigidbody 2D, for which only x and y count.
g.add_relative_force(force: math.DVec3, mode: play.ForceMode = .Force, of: play.GameObject = play.ME)
    The same along the object's own arrows.
g.add_force_at_position(force: math.DVec3, position: math.DVec3, mode: play.ForceMode = .Force, of: play.GameObject = play.ME)
    Pushes at a point, which also turns the object.
g.add_explosion_force(force: f64, center: math.DVec3, radius: f64, up: f64 = 0.0, mode: play.ForceMode = .Impulse, of: play.GameObject = play.ME)
    Pushes the object away from a point: with all of `force` there, and with nothing at `radius`.
g.add_torque(torque: math.DVec3, mode: play.ForceMode = .Force, of: play.GameObject = play.ME)
    Turns the object around an axis. With a Rigidbody 2D only z counts, to the left above zero.
g.linear_velocity(of: play.GameObject = play.ME) -> math.DVec3
    Meters per second.
g.set_linear_velocity(v: math.DVec3, of: play.GameObject = play.ME)
g.angular_velocity(of: play.GameObject = play.ME) -> math.DVec3
    Radians per second around each axis.
g.set_angular_velocity(v: math.DVec3, of: play.GameObject = play.ME)
g.mass(of: play.GameObject = play.ME) -> f64
g.raycast(from: math.DVec3, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Option<play.RaycastHit>
    The first collider that a ray meets. `mask` holds the layers that count; see `layer_mask`.
g.raycast_all(from: math.DVec3, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Vec<play.RaycastHit>
    Everything that it meets, the nearest first.
g.sphere_cast(from: math.DVec3, radius: f64, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Option<play.RaycastHit>
    The first collider that a rolling ball would meet.
g.linecast(a: math.DVec3, b: math.DVec3, mask: u32 = ALL) -> bool
    Whether something is between two points.
g.overlap_sphere(center: math.DVec3, radius: f64, mask: u32 = ALL) -> Vec<play.GameObject>
    The objects with a collider that reaches into a ball.
g.check_sphere(center: math.DVec3, radius: f64, mask: u32 = ALL) -> bool
g.collision() -> play.Collision
    The collision that `on_collision_enter` and its sisters tell about.
```

### Somebody with a Character Controller

```text
g.move_character(way: math.DVec3, of: play.GameObject = play.ME) -> play.Touches
    Moves along `way`, in meters: along walls, over steps and up slopes that are not too steep.
g.simple_move(speed: math.DVec3, of: play.GameObject = play.ME) -> bool
    Walks with a speed in meters per second, and falls by itself.
g.is_grounded(of: play.GameObject = play.ME) -> bool
    Whether somebody with a Character Controller stood on something after the last move.
g.character_velocity(of: play.GameObject = play.ME) -> math.DVec3
```

### The camera

```text
g.main_camera() -> play.GameObject
    The first camera that is on and has the tag MainCamera.
g.screen_point_to_ray(point: math.DVec3) -> Option<play.Ray>
    The ray from the main camera through a point of the picture, such as `mouse_position()`.
g.screen_to_world_point(point: math.DVec3) -> math.DVec3
    The place in the scene at a point of the picture. `z` is how far it is in front of the main camera. In
    a 2D game, `g.screen_to_world_point(g.mouse_position())` has the x and y of what is under the mouse.
g.world_to_screen_point(p: math.DVec3) -> math.DVec3
    Where a point of the world is in the picture, in points from the bottom left; z is how far it is in
    front of the camera, and below 0 behind it.
```

### Later, and other scripts

```text
g.invoke(function: str, seconds: f64)
    Calls a function of this script by its name after some seconds.
g.invoke_repeating(function: str, seconds: f64, every: f64)
    Calls it again and again: first after `seconds`, and then every `every` seconds.
g.cancel_invoke(function: str = "")
    Forgets what `invoke` started: one function, or all of this script with an empty name.
g.send_message(function: str, value: scene.Value, of: play.GameObject = play.ME)
    Calls a function with this name in every script on an object that has it, right after the running
    function ends. `value` goes to its last parameter.
g.broadcast_message(function: str, value: scene.Value, of: play.GameObject = play.ME)
    The same for the object and everything inside it.
```

### Scenes, chance and what stays

```text
g.load_scene(name: str)
    Opens another scene of the project at the end of this frame, by its name or path.
g.quit_game()
    Ends the game. In the editor it stops playing.
g.random() -> f64
    A number from 0 up to, but not, 1.
g.random_range(low: f64, high: f64) -> f64
g.random_int(low: i64, high: i64) -> i64
    A whole number from `low` up to, but not, `high`.
g.random_inside_sphere() -> math.DVec3
    A point inside a ball with the radius 1.
g.random_seed(seed: u64)
    The same seed gives the same numbers again.
g.set_pref_number(key: str, value: f64)
    Keeps a number until the game is played again, such as a high score.
g.pref_number(key: str, start: f64 = 0.0) -> f64
g.set_pref_text(key: str, value: str)
g.pref_text(key: str, start: str = "") -> str
g.delete_pref(key: str)
```

### 2D physics

```text
g.raycast_2d(from: math.DVec3, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Option<play.RaycastHit>
    The first 2D collider that a ray meets. `mask` holds the layers that count; see `layer_mask`. A ray
    that starts inside a collider meets that one at once, so give the layers of what you look for.
g.raycast_all_2d(from: math.DVec3, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Vec<play.RaycastHit>
    Everything that it meets, the nearest first.
g.linecast_2d(a: math.DVec3, b: math.DVec3, mask: u32 = ALL) -> bool
    Whether a 2D collider is between two points.
g.circle_cast(from: math.DVec3, radius: f64, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Option<play.RaycastHit>
    The first 2D collider that a circle would bump into on its way.
g.box_cast_2d(from: math.DVec3, size: math.DVec3, angle: f64, way: math.DVec3, distance: f64 = 1000000.0, mask: u32 = ALL) -> Option<play.RaycastHit>
    The same for a box. `size` is how wide and high it is, and `angle` how it is turned.
g.overlap_point(point: math.DVec3, mask: u32 = ALL) -> Vec<play.GameObject>
    The objects with a 2D collider at a point.
g.overlap_circle(center: math.DVec3, radius: f64, mask: u32 = ALL) -> Vec<play.GameObject>
    The objects with a 2D collider that reaches into a circle.
g.overlap_box_2d(center: math.DVec3, size: math.DVec3, angle: f64 = 0.0, mask: u32 = ALL) -> Vec<play.GameObject>
    The same for a box.
g.check_circle(center: math.DVec3, radius: f64, mask: u32 = ALL) -> bool
    Whether there is any 2D collider in a circle. Good to see whether somebody stands on the ground:
    `g.check_circle(feet, 0.1, g.layer_mask("Ground"))`.
g.check_box_2d(center: math.DVec3, size: math.DVec3, angle: f64 = 0.0, mask: u32 = ALL) -> bool
g.is_touching(other: play.GameObject, of: play.GameObject = play.ME) -> bool
    Whether the 2D colliders of two objects touched in the last step of physics.
g.is_touching_layers(mask: u32 = ALL, of: play.GameObject = play.ME) -> bool
    Whether the object touched a 2D collider on one of these layers in the last step of physics.
g.closest_point(point: math.DVec3, of: play.GameObject = play.ME) -> math.DVec3
    The point on the 2D colliders of an object that is nearest to another point.
```

### Sprites and animation

```text
g.sprite(of: play.GameObject = play.ME) -> play.Sprite
    The picture that the object shows.
g.set_sprite(sprite: play.Sprite, of: play.GameObject = play.ME)
    Shows another picture. Give the script a field of the type `play.Sprite` to choose it in the Inspector.
g.set_flip(x: bool, y: bool = false, of: play.GameObject = play.ME)
    Mirrors the picture from left to right, and with `y` upside down. Somebody who walks to the left is
    `g.set_flip(true)`.
g.play_animation(name: str = "", of: play.GameObject = play.ME)
    Plays a clip of the object's Animation component, by its name: `g.play_animation("Run")`. Without a
    name it plays the first one. A clip that plays already just goes on, so this may be called in every
    frame.
g.stop_animation(of: play.GameObject = play.ME)
    Stops the animation. The picture that shows stays.
g.is_animation_playing(name: str = "", of: play.GameObject = play.ME) -> bool
    Whether an animation plays, or the one with this name. One that does not loop ends by itself.
g.set_animation_speed(speed: f64, of: play.GameObject = play.ME)
    How fast animations of the object run: 2 is twice as fast, and below zero they run backward.
```

### Tilemaps

```text
g.world_to_cell(at: math.DVec3, of: play.GameObject = play.ME) -> play.Cell
    The cell of a tilemap at a place of the scene. `of` is the object with the Tilemap.
g.cell_to_world(cell: play.Cell, of: play.GameObject = play.ME) -> math.DVec3
    The place of the middle of a cell.
g.has_tile(cell: play.Cell, of: play.GameObject = play.ME) -> bool
    Whether a cell has a tile.
g.get_tile(cell: play.Cell, of: play.GameObject = play.ME) -> play.Tile
    The tile in a cell. Its `path` is empty where there is none.
g.set_tile(cell: play.Cell, tile: play.Tile, of: play.GameObject = play.ME)
    Puts a tile into a cell, or takes it away with `play.Tile {}`. Others bump into the new tiles from the
    next step of physics on.
```

### Types

```text
play.Ray { origin: math.DVec3, direction: math.DVec3 }
play.RaycastHit { object: play.GameObject, point: math.DVec3, normal: math.DVec3, distance: f64 }
    What a ray met: the object, where, the direction that the surface looks to, and how far it is.
play.Collision { object: play.GameObject, point: math.DVec3, normal: math.DVec3, speed: f64 }
    Two objects that bump into each other: the other one, where, the direction away from it, and how fast
    they met in meters per second.
play.ForceMode { Force, Acceleration, Impulse, VelocityChange }
    How a push works. `Force` and `Acceleration` push for as long as they are repeated in every
    `fixed_update`; `Impulse` and `VelocityChange` push once, like a kick. `Acceleration` and
    `VelocityChange` do the same to heavy and to light things.
play.Cell { x: i64 = 0, y: i64 = 0 }
    A cell of a tilemap: its column and its row.
play.Touches { below: bool = false, sides: bool = false, above: bool = false }
    What somebody with a Character Controller touches.
```
