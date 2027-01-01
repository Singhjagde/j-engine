// The page's half of the editor: loads the program, tells it what people do, asks it for frames and
// keeps its files. `apps/web` is the other half.
//
// `jengine.steps(text)` uses the editor from written steps and `jengine.find(words)` tells where words
// are on the screen, for tests and for programs that work with this page. An address that ends in
// `?memory` keeps every file in memory and has a clock that stands still, so that pictures repeat.
import { openGpu } from './gpu.js'
import { Files } from './files.js'
import { placeOf, meaningOf, modsOf, isBrowserKey } from './keys.js'

const view = document.getElementById('view')
const typing = document.getElementById('typing')
const note = document.getElementById('note')
const again = document.getElementById('again')
const inMemory = new URLSearchParams(location.search).has('memory')
const encoder = new TextEncoder()
const decoder = new TextDecoder()

// The pointers in the order of `shape_of` in `apps/web/web.blood`. The last one is locked to the view.
const POINTERS = ['default', 'text', 'pointer', 'ew-resize', 'ns-resize', 'nwse-resize', 'nesw-resize', 'move', 'crosshair', 'not-allowed', 'none']
const LOCKED = POINTERS.length - 1

let blood = null
let gpu = null
let files = null
// The program's names for the open editor and its files.
let app = 0n
let desk = 0n
let broken = false
/** Tells whoever wrote the steps that they are done. */
let stepsDone = null

// ---- trouble ------------------------------------------------------------------------------------

/** Everything that went wrong, for tests. */
const troubles = []

/** Ends the editor with a message that people can act on. */
function stop (why, button = 'Reload', action = () => location.reload()) {
  broken = true
  troubles.push(why)
  document.getElementById('words').textContent = why
  again.textContent = button
  again.onclick = action
  again.hidden = false
  note.hidden = false
  document.exitPointerLock?.()
  stepsDone?.(why)
  stepsDone = null
}

/** Tells people inside the editor, which goes on. */
function say (why) {
  troubles.push(why)
  console.error(why)
  if (app && !broken) { withBytes(encoder.encode(why), (at, size) => call('web_say', app, at, size)); ask() }
}

const CRASHES = { 1: 'a number went out of its range', 2: 'something was divided by zero', 4: 'something past the end of a list was used', 7: 'the memory is full', 9: 'a check failed' }

/** What a crash inside the program was, and where. */
function crashText (error) {
  if (!(error instanceof WebAssembly.RuntimeError) || !blood?.__blood_last_trap_ptr) return String(error?.message ?? error)
  const [kind, , place, size] = new Uint32Array(blood.memory.buffer, blood.__blood_last_trap_ptr() >>> 0, 4)
  const where = size > 0 && size < 400 ? ' in ' + decoder.decode(new Uint8Array(blood.memory.buffer, place, size)) : ''
  return (CRASHES[kind] ?? 'crash ' + kind) + where
}

function crash (error) {
  if (broken) return
  console.error(error)
  stop(`J Engine stopped working: ${crashText(error)}.\nYour files are safe. Reload the page to go on, and please report this at github.com/Singhjagde/j-engine/issues.`)
}
addEventListener('error', e => crash(e.error ?? e.message))
addEventListener('unhandledrejection', e => crash(e.reason))

// ---- talking to the program ---------------------------------------------------------------------

/** Calls the program, unless it has crashed. */
function call (name, ...words) {
  if (broken) return
  try { return blood[name](...words) } catch (error) { crash(error) }
}

/** Lends bytes to the program while `work` runs. */
function withBytes (bytes, work) {
  const size = Math.max(bytes.length, 1)
  const at = blood.blood_alloc(size, 16) >>> 0
  if (!at) throw Error('the memory is full')
  new Uint8Array(blood.memory.buffer, at, bytes.length).set(bytes)
  try { return work(at, bytes.length) } finally { if (!broken) blood.blood_free(at, size) }
}

const bytesAt = (at, size) => new Uint8Array(blood.memory.buffer, at >>> 0, Number(size))
const textAt = (at, size) => decoder.decode(bytesAt(at, size))

// What the program asks of the page; `apps/web/page.blood` says what each one does.
const page = {
  page_draw: (words, count, bytes, size) => gpu.draw(new Uint32Array(blood.memory.buffer, words >>> 0, Number(count)), bytesAt(bytes, size)),
  page_keep_file: (path, pathSize, bytes, size, time) => files?.keepFile(textAt(path, pathSize), bytesAt(bytes, size).slice(), time),
  page_keep_folder: (path, size) => files?.keepFolder(textAt(path, size)),
  page_forget: (path, size) => files?.forget(textAt(path, size)),
  page_seconds: () => inMemory ? 1.7e9 : Date.now() / 1000,
  page_ticks: () => performance.now() / 1000,
  page_zone: () => inMemory ? 0 : -60 * new Date().getTimezoneOffset(),
  page_open: (url, size) => { open(textAt(url, size), '_blank', 'noopener') },
  page_title: (text, size) => { document.title = textAt(text, size) },
  page_copy: (text, size) => { navigator.clipboard?.writeText(textAt(text, size)).catch(() => say('The browser did not let J Engine use the clipboard.')) },
  page_pointer: shape => point(shape),
  page_fill_screen: on => { fillScreen(on) },
  page_typing: on => { if (on) typing.focus({ preventScroll: true }); else typing.blur() },
  page_picture: (texture, name, size) => { savePicture(texture, textAt(name, size)) },
  page_steps_done: (trouble, size) => { const text = textAt(trouble, size); stepsDone?.(text); stepsDone = null },
  page_stop: (why, size) => stop(textAt(why, size) + '\nReload the page to try again.')
}

// ---- frames -------------------------------------------------------------------------------------

let asked = 0
let timer = 0
/** True while quick steps draw frames on a clock of their own. */
let hurried = false
/** How many seconds quick steps have put the editor's clock ahead of the page's. */
let ahead = 0
let size = { width: 0, height: 0 }

const clock = () => performance.now() / 1000 + ahead

/** Asks for a frame at the browser's next chance. */
function ask () { if (!asked && !broken && !hurried) asked = requestAnimationFrame(() => frame(clock())) }

function frame (time) {
  cancelAnimationFrame(asked)
  clearTimeout(timer)
  asked = 0
  if (view.width !== size.width || view.height !== size.height) { view.width = size.width; view.height = size.height }
  if (!view.width || !view.height) return
  const wake = call('web_frame', app, desk, time, view.width, view.height, devicePixelRatio)
  if (wake === undefined || hurried) return
  if (wake <= 0) ask(); else timer = setTimeout(ask, wake * 1000)
}

/** Keeps the picture as sharp as the screen, also when a point is not a whole number of pixels. */
function watchSize () {
  const fit = entry => {
    size = { width: Math.round(view.clientWidth * devicePixelRatio), height: Math.round(view.clientHeight * devicePixelRatio) }
    // This may be one pixel more or less. It is wrong while a browser's own tools imitate a phone.
    const box = entry?.devicePixelContentBoxSize?.[0]
    if (box && Math.abs(box.inlineSize - size.width) < 3 && Math.abs(box.blockSize - size.height) < 3) size = { width: box.inlineSize, height: box.blockSize }
  }
  fit()
  const observer = new ResizeObserver(entries => {
    fit(entries[0])
    // Drawing at once keeps the old picture from being stretched.
    if (app && !broken && !hurried) frame(clock())
  })
  try { observer.observe(view, { box: 'device-pixel-content-box' }) } catch { observer.observe(view) }
}

// ---- the mouse ----------------------------------------------------------------------------------

let buttons = 0
let pointer = 0
let lastX = 0
let lastY = 0

const isLocked = () => document.pointerLockElement === view

function point (shape) {
  if (pointer === LOCKED && isLocked()) document.exitPointerLock()
  pointer = shape
  view.style.cursor = POINTERS[shape]
  // Without the lock, turning still works until the mouse reaches the edge of the screen.
  if (shape === LOCKED && !inMemory) Promise.resolve(view.requestPointerLock?.()).catch(() => {})
}

function onPointer (e) {
  const ratio = view.width / view.clientWidth
  if (pointer === LOCKED) {
    const [x, y] = isLocked() ? [e.movementX, e.movementY] : [e.clientX - lastX, e.clientY - lastY]
    if (x || y) call('web_turn', app, x * ratio, y * ratio)
  } else if (e.type !== 'pointercancel') call('web_move', app, e.clientX * ratio, e.clientY * ratio)
  lastX = e.clientX
  lastY = e.clientY
  // The bits are left, right and middle, in the engine's own order. Some mice, such as those of remote
  // desktops, move without naming their buttons while they are locked; the release has its own event.
  const stray = e.type === 'pointermove' && !e.buttons && isLocked()
  const now = e.type === 'pointercancel' ? 0 : stray ? buttons : e.buttons & 7
  for (let b = 0; b < 3; b++) if ((now ^ buttons) >> b & 1) call('web_button', app, b, now >> b & 1, modsOf(e))
  buttons = now
  if (!now && e.pointerType === 'touch') call('web_leave', app)
  ask()
}

function listenToMouse () {
  view.addEventListener('pointerdown', e => {
    // The text field must not lose the keyboard; the editor decides who has it.
    e.preventDefault()
    if (e.isPrimary) { try { view.setPointerCapture(e.pointerId) } catch { /* The press ended already. */ } onPointer(e) }
  })
  for (const name of ['pointermove', 'pointerup', 'pointercancel']) view.addEventListener(name, e => { if (e.isPrimary) onPointer(e) })
  view.addEventListener('mousedown', e => e.preventDefault())
  view.addEventListener('pointerleave', () => { if (!buttons) { call('web_leave', app); ask() } })
  view.addEventListener('contextmenu', e => e.preventDefault())
  view.addEventListener('wheel', e => {
    e.preventDefault()
    // One notch of a wheel is 100 pixels, 3 lines or 1 page.
    const notch = [100, 3, 1][e.deltaMode]
    call('web_scroll', app, -e.deltaX / notch, -e.deltaY / notch)
    ask()
  }, { passive: false })
  document.addEventListener('pointerlockchange', () => {
    // Escape gives the mouse back, which ends what was going on with it.
    if (!isLocked() && pointer === LOCKED && buttons) { for (let b = 0; b < 3; b++) if (buttons >> b & 1) call('web_button', app, b, 0, 0); buttons = 0; ask() }
  })
  // A file that is dropped on the page would replace the editor.
  for (const name of ['dragover', 'drop']) addEventListener(name, e => e.preventDefault())
}

// ---- the keyboard -------------------------------------------------------------------------------

const held = new Map()

function letGo () {
  for (const [place, key] of held) call('web_key', app, key, place, 0, 0, 0)
  held.clear()
}

function listenToKeys () {
  addEventListener('keydown', e => {
    // An input method for Chinese or Japanese, for example, is putting letters together.
    if (e.isComposing || e.keyCode === 229 || isBrowserKey(e)) return
    const place = placeOf(e)
    const key = meaningOf(e, place)
    const mods = modsOf(e)
    const command = mods & 10
    // The browser tells what is pasted in an event of its own.
    if (command && !(mods & 5) && key === 86 || mods === 1 && key === 260) return
    // Letters reach the text field below; everything else is only for the editor.
    if (command || e.key.length > 1 && e.key !== 'Dead' && e.key !== 'Process' || document.activeElement !== typing) e.preventDefault()
    if (!place) return
    held.set(place, key)
    call('web_key', app, key, place, 1, e.repeat, mods)
    ask()
  })
  addEventListener('keyup', e => {
    const place = placeOf(e)
    if (held.has(place)) { call('web_key', app, held.get(place), place, 0, 0, modsOf(e)); held.delete(place) }
    // While the Command key is down, macOS does not tell when other keys go up.
    if (e.key === 'Meta') letGo()
    ask()
  })
  const typed = e => {
    if (e.isComposing) return
    for (const letter of typing.value) if (letter >= ' ') call('web_text', app, letter.codePointAt(0))
    typing.value = ''
    ask()
  }
  typing.addEventListener('input', typed)
  typing.addEventListener('compositionend', typed)
  addEventListener('paste', e => {
    e.preventDefault()
    withBytes(encoder.encode(e.clipboardData.getData('text/plain')), (at, size) => call('web_paste', app, at, size))
    ask()
  })
  addEventListener('blur', () => { letGo(); call('web_focus', app, 0); ask() })
  addEventListener('focus', () => { call('web_focus', app, 1); ask() })
}

// ---- the rest of the window ---------------------------------------------------------------------

async function fillScreen (on) {
  try { await (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()) } catch {
    call('web_filled_screen', app, 0)
    if (on) say('The browser did not let J Engine fill the screen.')
  }
}
document.addEventListener('fullscreenchange', () => { call('web_filled_screen', app, document.fullscreenElement ? 1 : 0); ask() })

/** Pictures that the written steps took, by their names. */
const pictures = new Map()

async function savePicture (texture, name) {
  const pixels = await gpu.read(texture)
  if (name) { pictures.set(name, pixels); return }
  const canvas = new OffscreenCanvas(pixels.width, pixels.height)
  canvas.getContext('2d').putImageData(pixels, 0, 0)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }))
  const now = new Date(Date.now() - 60000 * new Date().getTimezoneOffset()).toISOString()
  link.download = `editor ${now.slice(0, 10)} ${now.slice(11, 19).replaceAll(':', '.')}.png`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

// ---- written steps ------------------------------------------------------------------------------

/** The end of the steps before, or of the start. */
let before = null

/**
 * Uses the editor from written steps, one on each line, and resolves to why they stopped early, or to
 * an empty text. Steps wait for the steps before them. Browsers stop the frames of a tab that nobody
 * sees; with `quick` the steps work there too, on a clock of their own, 60 frames for each second, as
 * fast as the computer can draw.
 */
function steps (text, quick = false) {
  const take = () => takeSteps(text, quick)
  return before = before.then(take, take)
}

async function takeSteps (text, quick) {
  if (broken) return troubles.at(-1)
  const done = new Promise(resolve => { stepsDone = resolve })
  withBytes(encoder.encode(text), (at, size) => call('web_steps', app, at, size))
  if (!quick) { ask(); return done }
  hurried = true
  // The same steps see the same times whenever they start, so that their pictures repeat.
  const from = Math.ceil(clock() / 1024) * 1024
  let n = 0
  while (stepsDone) {
    frame(from + ++n / 60)
    // Now and then the card has to catch up.
    if (n % 20 === 0) await gpu.device.queue.onSubmittedWorkDone()
  }
  ahead = from + n / 60 - performance.now() / 1000
  hurried = false
  ask()
  return done
}

/** Where words are on the screen, in the page's points, or nothing. `n` 2 is the second from the front. */
function find (words, n = 1) {
  const place = withBytes(encoder.encode(words), (at, size) => call('web_find', app, at, size, n))
  ask()
  if (place === undefined || place < 0) return null
  const ratio = view.width / view.clientWidth
  return { x: Math.floor(place / 65536) / ratio, y: place % 65536 / ratio }
}

// ---- start --------------------------------------------------------------------------------------

async function get (name) {
  const answer = await fetch(name)
  if (!answer.ok) throw Error(`The file ${name} is missing on this server.`)
  return answer
}

function systemName () {
  const agent = navigator.userAgent
  const browser = [[/Edg\/([\d.]+)/, 'Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/Firefox\/([\d.]+)/, 'Firefox'], [/Chrome\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari']]
    .map(([find, name]) => { const found = agent.match(find); return found && `${name} ${found[1]}` }).find(Boolean) ?? 'a browser'
  const system = /Windows/.test(agent) ? 'Windows' : /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS/.test(agent) ? 'macOS' : 'Linux'
  return `${browser} on ${system}`
}

/** Two tabs would write over each other's files, so only one may have them. */
function onlyTab () {
  if (!navigator.locks) return true
  return new Promise(resolve => {
    navigator.locks.request('j-engine', { ifAvailable: true }, lock => {
      resolve(lock !== null)
      return lock && new Promise(() => {})
    })
  })
}

async function openFiles () {
  try {
    files = await Files.open(error => say(error?.name === 'QuotaExceededError'
      ? 'The browser has no room left, so your last change was not kept. Make room on the disk, or delete something.'
      : `The browser could not keep a file: ${error?.message ?? 'unknown trouble'}.`))
    for (const [path, { bytes, time }] of await files.all()) {
      withBytes(encoder.encode(path), (at, size) => {
        if (bytes) withBytes(bytes, (from, count) => call('web_file', desk, at, size, from, count, time)); else call('web_folder', desk, at, size)
      })
    }
    // Asks the browser not to throw the files away when the disk is full.
    navigator.storage?.persist?.().catch(() => {})
    return ''
  } catch (error) {
    files = null
    return `This browser does not let J Engine keep files, so your projects are gone when you close this page: ${error?.message ?? error}.`
  }
}

async function start () {
  if (!inMemory && !await onlyTab()) { stop('J Engine is open in another tab or window already. Close it there, then try again.', 'Try Again'); return }
  const [program, assets, card] = await Promise.all([
    get('jengine.wasm').then(answer => WebAssembly.compileStreaming(answer)),
    get('jengine.pack').then(answer => answer.arrayBuffer()),
    openGpu(view, message => say('The graphics card refused something: ' + message))
  ])
  gpu = card
  gpu.device.lost.then(info => { if (info.reason !== 'destroyed') { call('web_save', app, desk); stop('The graphics card stopped working for this page. Your files are safe.') } })
  blood = (await WebAssembly.instantiate(program, { env: page })).exports
  blood.__wasm_call_ctors?.()
  desk = call('web_files')
  const warning = inMemory ? '' : await openFiles()
  app = withBytes(new Uint8Array(assets), (from, count) => withBytes(encoder.encode(gpu.card), (name, nameSize) => withBytes(encoder.encode(systemName()), (system, systemSize) =>
    call('web_open', desk, from, count, name, nameSize, system, systemSize, gpu.formatCode)))) ?? 0n
  if (!app) return
  watchSize()
  listenToMouse()
  listenToKeys()
  // The page may go away without another word once nobody sees it.
  addEventListener('visibilitychange', () => { if (document.hidden) call('web_save', app, desk) })
  addEventListener('pagehide', () => call('web_save', app, desk))
  call('web_focus', app, document.hasFocus() ? 1 : 0)
  frame(inMemory ? 0 : clock())
  note.hidden = true
  if (warning) say(warning)
}

const ready = before = start().catch(error => { if (!broken) stop(String(error?.message ?? error), 'Try Again') })
globalThis.jengine = { steps, find, pictures, troubles, ready }
