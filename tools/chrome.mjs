// Opens a page of a local folder in Chrome and works with it over Chrome's debugging protocol.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const PLACES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
// Draws without a graphics card, for computers that have none.
const SOFTWARE = ['--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface', '--no-sandbox', '--disable-dev-shm-usage']

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Tries again until `test` gives something, and fails after `seconds`. */
export async function until (what, test, seconds = 40) {
  let last
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    try { const value = await test(); if (value) return value } catch (error) { last = error }
    await pause(30)
  }
  throw Error(`waited ${seconds} seconds for ${what}${last ? `: ${last.message}` : ''}`)
}

/** Serves a folder to this computer only. */
export async function serve (folder) {
  const root = path.resolve(folder)
  const server = http.createServer((request, answer) => {
    const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    const file = path.join(root, name.endsWith('/') ? name + 'index.html' : name)
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { answer.writeHead(404).end(); return }
    answer.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(fs.readFileSync(file))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { address: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

/** Starts Chrome with nothing kept from earlier runs: hidden, or with a window where `shown` is true. */
export async function openChrome ({ software = false, shown = false, width = 1280, height = 800, scale = 1 } = {}) {
  const program = PLACES.find(place => place && fs.existsSync(place))
  if (!program) throw Error('Chrome was not found; set CHROME to its path')
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'j-engine-'))
  const browser = spawn(program, [shown ? '--window-size=1320,960' : '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--enable-unsafe-webgpu', ...(software ? SOFTWARE : []), 'about:blank'], { stdio: 'ignore' })
  const port = await until('Chrome', () => fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0])
  const list = await until('a tab', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(tab => tab.type === 'page'))
  const socket = new WebSocket(list[0].webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const waiting = new Map()
  /** Errors in the page's console and errors that nothing caught. */
  const troubles = []
  let last = 0
  socket.onmessage = event => {
    const { id, result, error, method, params } = JSON.parse(event.data)
    if (id) { const [resolve, reject] = waiting.get(id); waiting.delete(id); if (error) reject(Error(error.message)); else resolve(result) }
    if (method === 'Runtime.exceptionThrown') troubles.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) troubles.push(params.args.map(a => a.value ?? a.description).join(' '))
    if (method === 'Log.entryAdded' && params.entry.level === 'error') troubles.push(`${params.entry.text} ${params.entry.url ?? ''}`)
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => { waiting.set(++last, [resolve, reject]); socket.send(JSON.stringify({ id: last, method, params })) })
  const resize = (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  // The page is told that it has the keyboard, whichever window is in front.
  await Promise.all([send('Runtime.enable'), send('Log.enable'), send('Page.enable'), send('Emulation.setFocusEmulationEnabled', { enabled: true }), resize(width, height, scale)])
  // A page may lock the mouse or fill the screen only in the window in front.
  if (shown) await send('Page.bringToFront')
  return {
    troubles, send, resize,
    /** What a piece of JavaScript in the page gives. */
    async run (code) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true })
      if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    },
    open: address => send('Page.navigate', { url: address }),
    async close () {
      const gone = new Promise(resolve => browser.once('exit', resolve))
      await send('Browser.close').catch(() => {})
      await Promise.race([gone, pause(3000)])
      browser.kill()
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
}
