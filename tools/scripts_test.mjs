// Plays the small games in tests/scripts and tests/flat with the desktop program, without a window: Blood compiles its
// scripts, and steps press the keys. Then it breaks the scripts in several ways and looks at what the
// Console says. Works on copies in a temporary folder.
// Usage: node tools/scripts_test.mjs PROGRAM
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const home = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const program = process.argv[2]
if (!program) { console.log('Name the program to test, such as "bin/J Engine.exe"'); process.exit(1) }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jengine-scripts-'))
let failed = 0

/** A copy of a project, with other scripts. */
function copy (from, name, scripts = {}) {
  const to = path.join(work, name)
  fs.cpSync(from, to, { recursive: true })
  for (const [file, change] of Object.entries(scripts)) {
    const full = path.join(to, 'Assets', 'Scripts', file)
    fs.writeFileSync(full, change(fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : ''))
  }
  return to
}

/** Uses the editor in a project and compares what stands in the Console at the end. */
async function play (title, project, steps, wanted) {
  const args = ['--hidden', '--home', project + '-home', '--size', '1280x800', ...steps.flatMap(s => ['--step', s]), '--step', 'log', project]
  let said
  try { said = (await promisify(execFile)(path.resolve(program), args, { timeout: 240000 })).stdout } catch (e) { said = `${e.stdout}${e.stderr}` }
  const lines = said.split(/\r?\n/).filter(x => x && !x.startsWith('J Engine ') && !x.startsWith('Opened '))
  const good = lines.length === wanted.length && wanted.every((w, i) => lines[i].includes(w))
  if (!good) failed++
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${title}${good ? '' : `\n--- wanted\n${wanted.join('\n')}\n--- came\n${lines.join('\n')}`}`)
}

/** A project with every example of the scripting guide as a script of its own. */
function guide () {
  const to = copy(path.join(home, 'tests', 'scripts'), 'guide')
  for (const [, code] of fs.readFileSync(path.join(home, 'docs', 'SCRIPTING.md'), 'utf8').matchAll(/```blood\r?\n(.*?)```/gs)) {
    fs.writeFileSync(path.join(to, 'Assets', 'Scripts', /pub struct (\w+)/.exec(code)[1] + '.blood'), code)
  }
  return to
}

const begin = ['ready', 'key Ctrl+P', 'wait 0.2']
const plain = copy(path.join(home, 'tests', 'scripts'), 'plain')
await play('a game with scripts, keys, prefabs, triggers, timers and two scenes', plain, [...begin, 'key Space', 'wait 1.5', 'hold D 1', 'wait 1', 'gone "Ending"'], [
  'Player is ready and ran 0.0 times before', 'Landed on Ground', 'Jump', 'Shot flies', 'Landed on Shot', 'Landed on Ground', 'Gold, and then Silver for 2, of 2', 'Collected 5', 'The coin is gone', 'The second scene', 'Goodbye'
])
// These start from what is compiled already.
await Promise.all([
  play('a 2D game with animations, tiles that are dug and built, and 2D physics', copy(path.join(home, 'tests', 'flat'), 'flat'), [
    'size 1400 860', 'game 960 540', 'ready', 'play', 'wait 0.6', 'hold D 0.9', 'wait 0.1', 'key Space', 'wait 1.8', 'click 669 405', 'wait 0.1', 'right 669 351', 'wait 0.2'
  ], ['Jump', 'Idle', 'Run', 'Hero took Coin', 'Idle', 'Jump', 'Idle', 'Dug 3, -1', 'Built 3, 0']),
  play('numbers that stay until the next time', copy(plain, 'again'), begin, ['ran 1.0 times before', 'Landed on Ground']),
  play('mistakes with their places, which keep Play away', copy(plain, 'mistakes', {
    'Coin.blood': t => t.replace('g.destroy()', 'g.destory()'), 'Ending.blood': t => t.replace('"leave", 0.5', '"leave", "soon"')
  }), ['ready', 'key Ctrl+P', 'wait 0.2', 'see "All compiler errors have to be fixed"'], [
    'Error: Assets/Scripts/Coin.blood(12,5): error: ', 'Error: Assets/Scripts/Ending.blood(6,'
  ]),
  play('a script that asks for too much', copy(plain, 'broken', {
    'Player.blood': t => t.replace('g.log("Jump")', 'let list: Vec<u64> = []; g.log("${list[me.coins + 2]}")')
  }), [...begin, 'key Space', 'wait 0.5', 'see "Play"'], ['ran 1.0 times', 'Landed on Ground', 'Error: Assets/Scripts/Player.blood(18): error: Player.update made the game stop: it asks a list']),
  play('the Profiler names the functions of scripts', copy(plain, 'costs'), ['ready', 'key Ctrl+7', 'key Ctrl+P', 'wait 0.5', 'see "Player.update()"', 'see "Physics"'], ['ran 1.0 times', 'Landed on Ground']),
  play('the examples of the scripting guide', guide(), ['ready', 'check'], ['No mistakes found.']),
  play('a script that never ends, and Stop', copy(plain, 'endless', {
    'Ending.blood': t => t, 'Coin.blood': t => t + '\npub fn Coin.start(mut me: Coin, mut g: play.Game) { while me.treasure.worth > 0 { me.treasure.worth += 1 } }\n'
  }), ['ready', 'key Ctrl+P', 'wait 6', 'see "The game has not answered"', 'key Ctrl+P', 'wait 0.2'], ['Warning: The game has not answered for 5 seconds.'])
])
// Windows lets go of programs a moment after they ended.
fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
process.exit(failed ? 1 : 0)
