// Writes the list of functions at the end of docs/SCRIPTING.md from the comments in play/ask.blood and ask2d.blood.
// Usage: node tools/guide.mjs [--check]   With --check it only tells whether the list is up to date.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const home = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const guide = path.join(home, 'docs', 'SCRIPTING.md')
const MARK = '## Everything that scripts can do\n'
const types = ['GameObject', 'Prefab', 'Ray', 'RaycastHit', 'Collision', 'ForceMode', 'Touches', 'Color', 'Cell', 'Sprite', 'Tile', 'TextAsset', 'ME', 'NONE']
const named = text => text.replace(new RegExp(`(?<![.\\w])(${types.join('|')})(?!\\w)`, 'g'), 'play.$1')

/** A function as scripts write it: `g.find(name: str) -> play.GameObject`. */
function asCalled (line) {
  let depth = 0
  let end = line.indexOf('(')
  for (; end < line.length; end++) { if (line[end] === '(') depth++; if (line[end] === ')' && --depth === 0) break }
  const back = /^ -> (.+?) \{/.exec(line.slice(end + 1))
  const head = line.slice('pub fn '.length, end + 1)
  const call = head.startsWith('Game.') ? head.replace(/^Game\.(\w+)\((mut )?g: Game(, )?/, 'g.$1(') : 'play.' + head
  const at = call.indexOf('(')
  return call.slice(0, at) + named(call.slice(at)).replace(/\bmove /g, '') + (back ? ' -> ' + named(back[1]) : '')
}

const parts = []
const kinds = []
let help = []
const source = ['ask.blood', 'ask2d.blood'].map(f => fs.readFileSync(path.join(home, 'play', f), 'utf8')).join('\n')
for (const line of source.split(/\r?\n/)) {
  if (line.startsWith('/// ')) { help.push(line.slice(4)); continue }
  if (line.startsWith('// ')) parts.push({ title: line.slice(3), lines: [] })
  const type = /^(?:@derive\(.*?\) )?pub (?:struct|enum) (.*)$/.exec(line)
  if (type) kinds.push('play.' + type[1].replace(/: .*/, m => named(m)), ...help.map(h => '    ' + h))
  if (line.startsWith('pub fn ')) parts.at(-1).lines.push(asCalled(line), ...help.map(h => '    ' + h))
  help = []
}
const block = lines => '```text\n' + lines.join('\n') + '\n```\n'
const list = MARK + '\nMade from the engine\'s own code by `tools/guide.mjs`. An object that is left out, `play.ME`, is the one that the script is on.\n\n' +
  parts.map(p => `### ${p.title}\n\n${block(p.lines)}`).join('\n') + '\n### Types\n\n' + block(kinds)

const now = fs.readFileSync(guide, 'utf8').replaceAll('\r\n', '\n')
const fresh = (now.includes(MARK) ? now.slice(0, now.indexOf(MARK)) : now) + list
if (process.argv.includes('--check')) {
  if (now !== fresh) { console.log('docs/SCRIPTING.md is out of date. Run: node tools/guide.mjs'); process.exit(1) }
  console.log('docs/SCRIPTING.md is up to date')
} else fs.writeFileSync(guide, fresh)
