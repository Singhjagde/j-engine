// Makes a game with nothing but the `bengine` tool, the way an AI does: a project, a script with a
// mistake, a scene, a check, and a game that is played and pictured. Works in a temporary folder.
// Usage: node tools/tool_test.mjs BENGINE
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tool = process.argv[2]
if (!tool) { console.log('Name the tool to test, such as bin/bengine.exe'); process.exit(1) }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jengine-tool-'))
const project = path.join(work, 'Ball Run')
const script = path.join(project, 'Assets', 'Scripts', 'Roller.blood')
let failed = 0

/** Runs the tool in the project and looks for words in what it prints. */
function run (title, args, wanted, good = true, folder = project) {
  const r = spawnSync(path.resolve(tool), args, { cwd: folder, encoding: 'utf8', timeout: 300000 })
  const said = `${r.stdout}${r.stderr}`
  const ok = (r.status === 0) === good && wanted.every(w => said.includes(w))
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${title}${ok ? '' : `\n--- bengine ${args.join(' ')}\n--- wanted\n${wanted.join('\n')}\n--- came (${r.status})\n${said}`}`)
  return r.stdout ?? ''
}

run('a new project', ['new', 'Ball Run', '--template', '3d'], ['Made '], true, work)
run('objects with values', ['scene', 'add', 'Cube', 'name=Ground', 'scale=[40, 0.2, 40]'], ['Added Ground'])
run('objects with components', ['scene', 'add', 'Sphere', 'name=Ball', 'position=[0, 2, 0]', 'Rigidbody'], ['Added Ball'])
fs.mkdirSync(path.dirname(script), { recursive: true })
const code = `namespace game

/// Rolls with the arrow keys.
pub struct Roller {
    push: f64 = 8.0
}

pub fn Roller.fixed_update(mut me: Roller, mut g: play.Game) { g.add_force(play.vec3(g.get_axis("Horizontal") * me.push, 0.0, 0.0)) }
pub fn Roller.on_collision_enter(mut me: Roller, mut g: play.Game, hit: play.Collision) { g.log("Hit \${g.name(hit.object)}") }
`
fs.writeFileSync(script, code.replace('g.name(', 'g.nam('))
run('a mistake with its place', ['check'], ['Assets/Scripts/Roller.blood(9,', '.nam'], false)
fs.writeFileSync(script, code)
run('a script on an object', ['scene', 'add', 'Roller', 'to', 'Ball', 'push=12'], ['Added Roller to Ball'])
run('a wrong field says what would be right', ['scene', 'set', 'Ball.Roller.pusch=3'], ['did you mean "push"?'], false)
run('everything is right', ['check'], ['No mistakes found.'])
const said = run('a game with keys, its Console and a picture', ['--json', 'play', 'hold D 1', '--objects', '--shot', 'shots/a.png', '--size', '640x360'], ['"ok":true', 'Hit Ground'])
try {
  const { data } = JSON.parse(said)
  const x = Number(/Ball {2}\[([-\d.]+)/.exec(data.objects.join('\n'))[1])
  const png = fs.readFileSync(path.join(project, 'shots', 'a.png'))
  const size = [png.readUInt32BE(16), png.readUInt32BE(20)]
  if (x < 2 || size[0] !== 640 || size[1] !== 360) { failed++; console.log(`FAIL  the ball rolled to ${x}, and the picture is ${size.join('x')}`) } else console.log('ok    the ball rolled, and the picture has the right size')
} catch (e) { failed++; console.log(`FAIL  ${e.message}`) }
run('a prefab and a copy of it, by steps', ['use', 'prefab Ball Assets', 'add Assets/Ball.prefab name="Ball 2" position=[3, 1, 0]', 'save'], ['Made Assets/Ball.prefab', 'Added Ball 2'])
run('the saved scene is as before', ['scene', 'get', 'Ball.position'], ['[0, 2, 0]'])
// A 2D level without a mouse: a sheet of pictures becomes sprites, an animation and tiles.
const level = path.join(work, 'Hill')
run('a new 2D project', ['new', 'Hill', '--template', '2d'], ['Made '], true, work)
for (const name of ['Hero.png', 'Ground.png']) fs.copyFileSync(path.join(import.meta.dirname, '..', 'tests', 'flat', 'Assets', name), path.join(level, 'Assets', name))
run('sprites, an animation and tiles from pictures', ['use',
  'slice Assets/Hero.png size=16x16 pixels_per_unit=16 filter_mode=Point', 'slice Assets/Ground.png size=16x16 pixels_per_unit=16 filter_mode=Point',
  'clip Assets/Run.anim Assets/Hero.png#0-3 samples=10', 'add tilemap', 'paint Tilemap Assets/Ground.png#Ground_1 -3,-2 to 3,-2', 'paint Tilemap Square 0,0', 'tiles Tilemap', 'save'
], ['Assets/Run.anim: 4 pictures, 0.4 s', '-2  aaaaaaa', '0  ...b...', 'a = Assets/Ground Tiles/Ground_1.tile'], true, level)
run('nothing is wrong in the 2D project', ['check'], ['No mistakes found.'], true, level)
// Windows lets go of programs a moment after they ended.
fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
process.exit(failed ? 1 : 0)
