// J Engine web host: loads the game, feeds it input 60 times a second and shows the result.
// window.BE is filled in by `bengine`: { wasm, scene, assets, base, seen, shot }.
(function () {
'use strict'
const BE = window.BE, $ = s => document.querySelector(s)
const view = $('#view'), hud = $('#hud'), g2 = hud.getContext('2d'), startBox = $('#start'), errorBox = $('#error')
const LAYOUT = 1, FLOATS = 2080 + 8192 * 24, TEXT = 1 << 18, STEP = 1 / 60
const BIT = { forward: 1, back: 2, left: 4, right: 8, jump: 16, fire: 32, aim: 64, use: 128, sprint: 256, reload: 512, restart: 1024 }
const KEYS = { KeyW: 1, ArrowUp: 1, KeyS: 2, ArrowDown: 2, KeyA: 4, ArrowLeft: 4, KeyD: 8, ArrowRight: 8, Space: 16, KeyF: 32, KeyE: 128, ShiftLeft: 256, ShiftRight: 256, KeyR: 512, Enter: 1024 }
const enc = new TextEncoder(), dec = new TextDecoder()

let ex = null, game = 0n, framePtr = 0, textPtr = 0, scene = null, sceneText = '', gfx = null
let held = 0, tapped = 0, lookX = 0, lookY = 0, last = 0, bank = 0, running = false, broken = false, hudKey = '', overlay = { hud: [], sounds: [] }

function fail (e) {
  broken = true; const text = String(e && e.message || e)
  errorBox.textContent = text; errorBox.hidden = false
  console.error('BENGINE: ' + text.replace(/\n/g, ' | ')); document.title = 'error'
}
window.addEventListener('error', e => fail(e.error || e.message))
window.addEventListener('unhandledrejection', e => fail(e.reason))

// ---- talking to the game -----------------------------------------------------------------------
function withText (s, f) { const b = enc.encode(s), p = ex.blood_alloc(Math.max(b.length, 1), 16) >>> 0; if (!p) throw Error('out of memory'); new Uint8Array(ex.memory.buffer, p, b.length).set(b); try { return f(p, b.length) } finally { ex.blood_free(p, Math.max(b.length, 1)) } }
function takeText (n) { return dec.decode(new Uint8Array(ex.memory.buffer, textPtr, Math.min(n, TEXT))) }
function trapText (err) {
  if (!(err instanceof WebAssembly.RuntimeError) || !ex.__blood_last_trap_ptr) return err
  const p = ex.__blood_last_trap_ptr() >>> 0, d = new DataView(ex.memory.buffer, p, 16), fn = d.getUint32(8, true), len = d.getUint32(12, true)
  const where = len > 0 && len < 400 ? ' in ' + dec.decode(new Uint8Array(ex.memory.buffer, fn, len)) : ''
  const kinds = { 1: 'a number went out of range (integer overflow)', 2: 'division by zero', 4: 'an index past the end of a list', 5: 'a broken `requires` rule', 7: 'out of memory', 9: 'a failed assert' }
  return Error('The game crashed: ' + (kinds[d.getUint32(0, true)] || 'crash code ' + d.getUint32(0, true)) + where + '.\nRun `bengine sim` with the same steps and input to see the file and line.')
}
const call = f => { try { return f() } catch (e) { throw trapText(e) } }

async function bytes (name) {
  const src = BE.assets && BE.assets[name] ? BE.assets[name] : (BE.base || '') + 'assets/' + name.split('/').map(encodeURIComponent).join('/')
  const r = await fetch(src, { cache: 'no-store' }); if (!r.ok) throw Error('Missing asset: ' + name); return r.arrayBuffer()
}
// An <img> also opens .svg files, which createImageBitmap refuses.
async function picture (blob) { const url = URL.createObjectURL(blob), im = new Image(); im.src = url; try { await im.decode() } catch { throw Error('the file is not a picture this browser can read') } finally { URL.revokeObjectURL(url) } return im }
async function loadAssets () {
  gfx.clearAssets()
  const type = n => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' })[n.split('.').pop().toLowerCase()] || 'image/png'
  for (const n of scene.images || []) { let im; try { im = await picture(new Blob([await bytes(n)], { type: type(n) })) } catch (e) { throw Error('Cannot load image ' + n + ': ' + e.message) } gfx.addImage(im) }
  for (const n of scene.models || []) { try { await gfx.addModel(await bytes(n)) } catch (e) { throw Error('Cannot load model ' + n + ': ' + e.message) } }
}
function openGame (text) {
  const n = withText(text, (p, l) => call(() => ex.be_problems(p, l, textPtr, TEXT)))
  const problems = JSON.parse(takeText(n))
  if (problems.length) throw Error('scene.json has mistakes:\n' + problems.map(p => '  ' + p.path + ': ' + p.message + (p.hint ? '  ' + p.hint : '')).join('\n'))
  if (game) ex.be_close(game)
  sceneText = text; scene = JSON.parse(text); game = withText(text, (p, l) => call(() => ex.be_open(p, l)))
  document.title = scene.name || 'J Engine'
}
async function loadWasm () {
  const buf = typeof BE.wasm === 'string' && BE.wasm.length > 2000 ? Uint8Array.from(atob(BE.wasm), c => c.charCodeAt(0)) : await (await fetch(BE.wasm, { cache: 'no-store' })).arrayBuffer()
  const m = await WebAssembly.instantiate(buf, {}); ex = m.instance.exports; if (ex.__wasm_call_ctors) ex.__wasm_call_ctors()
  framePtr = ex.blood_alloc(FLOATS * 4, 16) >>> 0; textPtr = ex.blood_alloc(TEXT, 16) >>> 0; game = 0n
  if (!framePtr || !textPtr) throw Error('out of memory')
}

// ---- sound: small synthesised effects, so games need no audio files ------------------------------
let ac = null, out = null, noiseBuf = null
function audioOn () {
  if (ac) { ac.resume(); return }
  try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch { return }
  out = ac.createDynamicsCompressor(); const v = ac.createGain(); v.gain.value = .5; out.connect(v); v.connect(ac.destination)
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
}
function tone (type, from, to, len, vol, at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len) }
function hiss (freq, end, len, vol, q = .8, type = 'lowpass') { const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + len) }
const SOUNDS = {
  shoot () { hiss(5200, 300, .16, .7); tone('square', 420, 60, .12, .28) }, hit () { hiss(2600, 700, .07, .5, 2, 'bandpass'); tone('triangle', 900, 340, .08, .3) },
  jump () { tone('sine', 260, 520, .14, .22) }, land () { hiss(420, 90, .13, .55) }, step () { hiss(620 + Math.random() * 260, 160, .06, .16) },
  pickup () { tone('triangle', 660, 660, .09, .3); tone('triangle', 990, 990, .16, .3, .07) }, explode () { hiss(1500, 40, .7, 1); tone('sine', 130, 28, .55, .8) },
  hurt () { tone('sawtooth', 240, 90, .22, .3); hiss(900, 200, .14, .3) }, click () { tone('square', 1100, 800, .035, .14) },
  win () { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, .32, .28, i * .11)) }, lose () { [392, 330, 262, 196].forEach((f, i) => tone('sawtooth', f, f * .97, .34, .16, i * .16)) },
}

// ---- input ---------------------------------------------------------------------------------------
const wantsLock = () => scene && (scene.mode || '3d') === '3d' && (scene.player || {}).control !== 'still'
const touchy = matchMedia('(pointer:coarse)').matches
function press (bit) { held |= bit; tapped |= bit }
addEventListener('keydown', e => { const b = KEYS[e.code]; if (!b || !running) return; if (e.code !== 'Enter' || e.target === document.body) e.preventDefault(); if (!e.repeat) press(b) })
addEventListener('keyup', e => { held &= ~(KEYS[e.code] || 0) })
addEventListener('blur', () => { held = 0 })
addEventListener('contextmenu', e => e.preventDefault())
addEventListener('mousedown', e => { if (!running || touchy || (wantsLock() && !document.pointerLockElement && lockWorks)) return; press(e.button === 2 ? BIT.aim : BIT.fire) })
addEventListener('mouseup', e => { held &= ~(e.button === 2 ? BIT.aim : BIT.fire) })
addEventListener('mousemove', e => { if (!running || (!document.pointerLockElement && (lockWorks || !wantsLock() || touchy))) return; const s = held & BIT.aim ? .05 : .11; lookX += Math.max(-300, Math.min(300, e.movementX)) * s; lookY -= Math.max(-300, Math.min(300, e.movementY)) * s })
// Without mouse capture (some embedded pages refuse it) plain mouse movement still turns the view.
let lockWorks = false
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) lockWorks = true; if (!document.pointerLockElement && wantsLock() && !touchy && running) pause() })

function pause () { running = false; held = 0; showStart('Paused') }
function showStart (label) {
  startBox.querySelector('h1').textContent = scene.name || 'J Engine'
  startBox.querySelector('button').textContent = label === 'Paused' ? 'Resume' : 'Play'
  const c = (scene.player || {}).control, flat = scene.mode === '2d'
  startBox.querySelector('p').textContent = touchy ? 'Left side moves, right side looks' : flat ? (c === 'topdown' ? 'WASD or arrow keys to move' : 'A and D to move, Space to jump') : 'WASD to move, mouse to look, click to fire, Space to jump, Shift to run'
  startBox.hidden = false
}
async function play () {
  if (broken) return
  audioOn(); startBox.hidden = true; $('#touch').hidden = !touchy
  running = true; bank = 0; last = performance.now(); pace.rest()
  // Some browsers never answer this request, so the game does not wait for it.
  if (wantsLock() && !touchy) { try { await view.requestPointerLock() } catch { } }
}
startBox.addEventListener('click', play)

function buildTouch () {
  const box = $('#touch'), add = (cls, css, text) => { const d = document.createElement('div'); d.className = cls; Object.assign(d.style, css); d.textContent = text || ''; box.appendChild(d); return d }
  const stick = add('pad', { width: '120px', height: '120px', left: '28px', bottom: '34px' }), nub = add('pad', { width: '54px', height: '54px', left: '61px', bottom: '67px' })
  const flat = scene.mode === '2d', B = [['Jump', BIT.jump, 24, 40]]; if (!flat) B.push(['Fire', BIT.fire, 112, 86]); else B.push(['Act', BIT.use, 112, 86])
  for (const [t, bit, r, b] of B) { const d = add('pad btn', { width: '76px', height: '76px', right: r + 'px', bottom: b + 'px' }, t); d.addEventListener('pointerdown', e => { e.stopPropagation(); press(bit); d.classList.add('on') }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) d.addEventListener(n, () => { held &= ~bit; d.classList.remove('on') }) }
  let move = null, look = null
  const steer = e => { const x = e.clientX - move.x, y = e.clientY - move.y, l = Math.hypot(x, y); held &= ~(15 | BIT.sprint); if (l > 14) { if (x > l * .38) held |= 8; if (x < -l * .38) held |= 4; if (y < -l * .38) held |= 1; if (y > l * .38) held |= 2; if (l > 74) held |= BIT.sprint } const k = Math.min(1, 46 / (l || 1)); nub.style.transform = `translate(${x * k}px,${y * k}px)` }
  addEventListener('pointerdown', e => { if (!running || e.pointerType === 'mouse') return; if (e.clientX < innerWidth * .45 && !move) { move = { id: e.pointerId, x: e.clientX, y: e.clientY } } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY } })
  addEventListener('pointermove', e => { if (move && e.pointerId === move.id) steer(e); if (look && e.pointerId === look.id) { lookX += (e.clientX - look.x) * .28; lookY -= (e.clientY - look.y) * .28; look.x = e.clientX; look.y = e.clientY } })
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (move && e.pointerId === move.id) { move = null; held &= ~(15 | BIT.sprint); nub.style.transform = '' } if (look && e.pointerId === look.id) look = null })
}

// ---- picture ---------------------------------------------------------------------------------------
function drawHud (items) {
  const w = hud.width, h = hud.height, s = h / 1080; g2.clearRect(0, 0, w, h)
  for (const i of items) {
    const x = i.x * w, y = i.y * h, px = i.size * s
    if (i.kind === 'text') {
      g2.font = `700 ${px}px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`; g2.textAlign = i.align; g2.textBaseline = 'middle'; g2.lineJoin = 'round'
      g2.lineWidth = Math.max(2, px * .14); g2.strokeStyle = 'rgba(0,0,0,.55)'; g2.strokeText(i.text, x, y); g2.fillStyle = i.color; g2.fillText(i.text, x, y)
    } else if (i.kind === 'bar') {
      const bw = i.width * s, r = px / 2, p = 3 * s, bar = (X, Y, W, H, c) => { if (W <= 0) return; g2.fillStyle = c; g2.beginPath(); g2.roundRect(X, Y, W, H, Math.min(r, W / 2, H / 2)); g2.fill() }
      bar(x - p, y - p, bw + p * 2, px + p * 2, 'rgba(0,0,0,.5)'); bar(x, y, bw * i.fill, px, i.color)
    } else if (i.kind === 'cross') {
      for (const [lw, c] of [[5 * s, 'rgba(0,0,0,.45)'], [2.4 * s, i.color]]) { g2.lineWidth = lw; g2.strokeStyle = c; g2.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g2.moveTo(x + a * px * .35, y + b * px * .35); g2.lineTo(x + a * px, y + b * px) } g2.stroke() }
    }
  }
}
// Lowers the picture's resolution when the graphics chip cannot keep up. Text stays sharp.
const pace = {
  scale: 1, before: 0, sum: 0, count: 0, done: false,
  rest () { this.sum = 0; this.count = -40 },
  frame (ms) {
    if (this.done || BE.shot || ms > 250) return
    if (++this.count <= 0) return
    this.sum += ms; if (this.count < 50) return
    const mean = this.sum / this.count; this.sum = 0; this.count = -10
    // If the last cut did not help, the picture was not the problem, so undo it.
    if (this.before && mean > this.before * .96) { this.scale = Math.min(1, this.scale / .8); this.done = true; return }
    this.before = 0
    if (mean > 21) { if (this.scale < .5) { this.done = true; return } this.before = mean; this.scale *= .8 }
  },
}
function size () {
  // A picture has its own size: the hidden browser's window is a little shorter than what it saves.
  const r = Math.min(devicePixelRatio || 1, touchy ? 1.5 : 2)
  const w = BE.shot ? BE.shot.width : Math.max(1, Math.round(innerWidth * r)), h = BE.shot ? BE.shot.height : Math.max(1, Math.round(innerHeight * r))
  if (hud.width !== w || hud.height !== h) { hud.width = w; hud.height = h; hudKey = '' }
  const vw = Math.max(1, Math.round(w * pace.scale)), vh = Math.max(1, Math.round(h * pace.scale))
  if (view.width !== vw || view.height !== vh) { view.width = vw; view.height = vh }
}
function paint (alpha) {
  size()
  call(() => ex.be_frame(game, alpha, view.width / view.height, framePtr, FLOATS))
  const frame = new Float32Array(ex.memory.buffer, framePtr, FLOATS)
  if (frame[87] !== LAYOUT) throw Error('This game holds a different engine version than the tool that runs it.\nRun `bengine upgrade` in the game folder.')
  gfx.draw(frame, view.width, view.height)
  const n = call(() => ex.be_overlay(game, textPtr, TEXT)), text = takeText(n)
  if (text !== hudKey) { hudKey = text; overlay = JSON.parse(text); drawHud(overlay.hud); if (ac && running) for (const s of new Set(overlay.sounds)) if (SOUNDS[s]) SOUNDS[s]() }
}
function step () { call(() => ex.be_tick(game, held | tapped, lookX, lookY)); tapped = 0; lookX = 0; lookY = 0 }
function loop (now) {
  if (!broken) {
    try {
      if (running) { pace.frame(now - last); bank = Math.min(bank + (now - last) / 1000, .1); while (bank >= STEP) { step(); bank -= STEP } }
      last = now; paint(running ? bank / STEP : 1)
    } catch (e) { fail(e) }
  }
  requestAnimationFrame(loop)
}

// ---- live reload: `bengine preview` answers /__version with a line per changing part ------------------
async function watch () {
  let seen = BE.seen
  for (;;) {
    await new Promise(r => setTimeout(r, 400))
    try {
      const v = await (await fetch('__version', { cache: 'no-store' })).json()
      if (v.error) { if (!broken || errorBox.textContent !== v.error) fail(v.error); seen = v; continue }
      if (v.code !== seen.code || v.host !== seen.host || (broken && v.scene !== seen.scene) || seen.error) { location.reload(); return }
      if (v.scene !== seen.scene) { const t = await (await fetch('scene.json', { cache: 'no-store' })).text(); try { openGame(t); await loadAssets(); errorBox.hidden = true } catch (e) { fail(e) } }
      seen = v
    } catch { /* the preview server is restarting */ }
  }
}

// Tools can drive the game from the console: bengine.state(), bengine.script('forward:60'), bengine.run(120).
window.bengine = {
  state: all => JSON.parse(takeText(ex.be_report(game, all ? 1 : 0, textPtr, TEXT))),
  script: s => { const n = withText(s, (p, l) => ex.be_script(game, p, l, textPtr, TEXT)); if (n) throw Error(takeText(n)) },
  run: n => { for (let i = 0; i < n; i++) step(); paint(1) },
  stats: () => ({ ...gfx.stats, width: view.width, height: view.height, scale: pace.scale }),
}

async function boot () {
  if (!BE) throw Error('This page has no game in it. Build it with `bengine export web`.')
  gfx = new window.BloodRenderer(view, !!BE.shot)
  await loadWasm()
  openGame(BE.scene && BE.scene.length < 300 && !BE.scene.includes('{') ? await (await fetch(BE.scene, { cache: 'no-store' })).text() : BE.scene)
  await loadAssets()
  if (BE.shot) {
    if (BE.shot.script) window.bengine.script(BE.shot.script)
    for (let i = 0; i < BE.shot.steps; i++) step()
    const state = JSON.stringify(window.bengine.state(false)); paint(1); console.log('BENGINE-STATE ' + state); document.title = 'ready'; return
  }
  buildTouch(); step(); showStart('Play'); last = performance.now(); requestAnimationFrame(loop)
  
}
boot().catch(fail).then(() => { if (BE && BE.seen) watch() })
})()
