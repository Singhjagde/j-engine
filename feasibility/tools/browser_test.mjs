// Opens out/web in a real headless Chrome, checks the triangle and the physics, and saves a picture.
// Usage: node tools/browser_test.mjs [--software]   (--software draws without a graphics card, for CI)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const root = path.join(here, 'out', 'web')
const software = process.argv.includes('--software')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' }
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p))
if (!chrome) throw new Error('Chrome not found; set CHROME to its path')

const server = http.createServer((req, res) => {
    const name = req.url === '/' ? 'index.html' : path.basename(req.url)
    const file = path.join(root, name)
    if (!fs.existsSync(file)) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
}).listen(0, '127.0.0.1')
await new Promise(done => server.once('listening', done))

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'j-engine-'))
const flags = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--enable-unsafe-webgpu', '--window-size=420,420']
if (software) flags.push('--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface', '--no-sandbox', '--disable-dev-shm-usage')
const browser = spawn(chrome, [...flags, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' })
let failed = true
try {
    const until = async (what, test) => {
        for (const end = Date.now() + 40000; Date.now() < end;) {
            const value = await test().catch(() => undefined)
            if (value) return value
            await new Promise(done => setTimeout(done, 100))
        }
        throw new Error(`timed out waiting for ${what}`)
    }
    const port = await until('Chrome', async () => fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0])
    const page = await until('the page', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'))
    const socket = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail })
    let id = 0
    const waiting = new Map()
    socket.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result) }
    const call = (method, params = {}) => new Promise(done => { waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params })) })
    const result = await until('the probe', async () => (await call('Runtime.evaluate', { expression: 'window.result', returnByValue: true })).result.value)
    fs.writeFileSync(path.join(here, 'out', 'triangle.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64'))
    console.log(JSON.stringify(result, null, 1))

    const strongest = rgb => rgb ? rgb.indexOf(Math.max(...rgb)) : -1
    const checks = {
        'no page or WebGPU errors': !result.error && result.errors.length === 0,
        'triangle covers about a third of the view': result.triangle > 0.28 && result.triangle < 0.36,
        'corners are red, green and blue': strongest(result.top) === 0 && strongest(result.left) === 1 && strongest(result.right) === 2,
        'background is dark blue': result.corner?.join() === '13,13,51',
        'the box rests on the floor': Math.abs(result.box - 0.5) < 0.02,
        'Blood and C share memory safely': result.damaged === 0,
    }
    for (const [name, ok] of Object.entries(checks)) console.log(ok ? 'ok  ' : 'FAIL', name)
    failed = Object.values(checks).includes(false)
    await call('Browser.close')
} finally {
    browser.kill()
    server.close()
}
process.exit(failed ? 1 : 0)
