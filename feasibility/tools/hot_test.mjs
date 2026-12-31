// Swaps game code twice while a program runs, and times how long each change takes to go live.
// Usage: node tools/hot_test.mjs   (blood and clang on PATH, or BLOOD set to the compiler)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const blood = process.env.BLOOD ?? 'blood'
const extension = { win32: 'dll', darwin: 'dylib' }[process.platform] ?? 'so'
const host = path.join(here, 'out', process.platform === 'win32' ? 'hot_host.exe' : 'hot_host')
const folder = path.join(here, 'out', 'hot')
const source = path.join(here, 'hot', 'game', 'game.blood')
const original = fs.readFileSync(source, 'utf8')
fs.rmSync(folder, { recursive: true, force: true })
fs.mkdirSync(folder, { recursive: true })

const build = (...args) => {
    const run = spawnSync(blood, ['build', ...args], { cwd: here, encoding: 'utf8' })
    if (run.status !== 0) throw new Error(run.stdout + run.stderr)
}
const lines = []
let program
try {
    build('hot_host.main', '-o', host)
    program = spawn(host, [folder, extension], { stdio: ['ignore', 'pipe', 'inherit'] })
    let text = ''
    program.stdout.on('data', data => { text += data; lines.splice(0, lines.length, ...text.split('\n').filter(Boolean)) })
    for (const version of [1, 2, 3]) {
        fs.writeFileSync(source, original.replace('SPEED: f64 = 1.0', `SPEED: f64 = ${version}.0`))
        const saved = Date.now()
        // Each build gets its own file name, because Windows locks a library that is in use.
        build('hot_game', '--dev', '--emit', 'cdylib', '-o', path.join(folder, `game${version}.${extension}`))
        const built = Date.now()
        fs.writeFileSync(path.join(folder, `game${version}.ready`), '')
        while (lines.length < version) {
            if (Date.now() - built > 20000) throw new Error('the program did not pick up version ' + version + '\n' + lines.join('\n'))
            await new Promise(done => setTimeout(done, 5))
        }
        console.log(`${lines[version - 1]}   (build ${built - saved} ms, live after ${Date.now() - saved} ms)`)
        await new Promise(done => setTimeout(done, 300))
    }
} finally {
    fs.writeFileSync(source, original)
    program?.kill()
}
const seen = lines.map(line => line.match(/ticks (\d+) -> (\d+), speed (\d+)/)?.slice(1).map(Number))
const ok = seen.length === 3 && seen.every((s, i) => s && s[2] === i + 1) && seen[1][0] > 10 && seen[2][0] > seen[1][0]
console.log(ok ? 'ok   new code went live twice and the game state survived' : 'FAIL ' + JSON.stringify(seen))
process.exit(ok ? 0 : 1)
