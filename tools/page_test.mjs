// Uses the editor in Chrome the way a person does, with real mouse and keyboard events, and
// checks what the page itself has to do: input, the clipboard, full screen, a downloaded picture, files
// that survive a reload, sharp pictures, one tab.
// Usage: node tools/page_test.mjs [FOLDER] [--software] [--window]
// FOLDER is bin/web unless you name another. With --window Chrome is not hidden: only then does it let
// a page lock the mouse and fill the screen, so only then are these two checked.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openChrome, serve, until } from './chrome.mjs'
import { readPng } from './png.mjs'

const words = process.argv.slice(2)
const shown = words.includes('--window')
const folder = words.find(word => !word.startsWith('--')) ?? 'bin/web'
const site = await serve(folder)
const chrome = await openChrome({ software: words.includes('--software'), shown })
const { run, send } = chrome
let failed = 0

async function check (name, work) {
  const start = Date.now()
  try {
    await work()
    const troubles = [...await run('jengine.troubles'), ...chrome.troubles]
    if (troubles.length) throw Error('the page reported: ' + troubles.join('; '))
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`)
  } catch (error) {
    failed++
    chrome.troubles.length = 0
    const picture = path.join(os.tmpdir(), `j-engine-page-${failed}.png`)
    fs.writeFileSync(picture, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'))
    console.log(`FAIL  ${name}: ${error.message}. The page looked like this: ${picture}`)
  }
}
const expect = (ok, what) => { if (!ok) throw Error(what) }

// ---- a person's hands ---------------------------------------------------------------------------
const place = (text, n = 1) => run(`jengine.find(${JSON.stringify(text)}, ${n})`)
const see = (text, n = 1) => until(`"${text}"`, () => place(text, n), 10)
const gone = (text, n = 1) => until(`"${text}" to go away`, async () => !await place(text, n), 10)
const seeKeyboard = () => until('a field that has the keyboard', () => run('document.activeElement.id === "typing"'), 10)
const bits = { left: 1, right: 2, middle: 4 }
const mouse = (type, { x, y }, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more })
async function press (at, button = 'left') {
  await mouse('mouseMoved', at)
  await mouse('mousePressed', at, { button, buttons: bits[button], clickCount: 1 })
  await mouse('mouseReleased', at, { button, buttons: 0, clickCount: 1 })
}
const click = async (text, n = 1) => press(await see(text, n))
async function type (text) { for (const letter of text) await send('Input.dispatchKeyEvent', { type: 'char', text: letter }) }
const KEYS = { Enter: 13, Escape: 27, F2: 113, F12: 123, KeyA: 65, KeyC: 67, KeyP: 80, KeyS: 83, KeyW: 87 }
const [ALT, CTRL] = [1, 2]
async function key (code, modifiers = 0, letter = code) {
  const event = { code, key: letter, modifiers, windowsVirtualKeyCode: KEYS[code] }
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
}
const open = async (more = '') => {
  await chrome.open(site.address + more)
  await until('the editor', () => run('globalThis.jengine ? jengine.ready.then(() => true) : false'))
}

try {
  await check('the page opens with the list of projects', async () => {
    await open()
    await see('Welcome to J Engine')
    expect(await run('document.title') === 'J Engine: Projects', 'the tab has another title')
    expect(await run('document.getElementById("note").hidden'), 'the loading text is still there')
  })
  await check('a project is made with the mouse and the keyboard', async () => {
    await click('New project')
    await see('Create project')
    await seeKeyboard()
    await type('Mein Spiel ä')
    await see('/home/J Engine Projects/Mein Spiel ä')
    await key('Enter')
    await see('Hierarchy')
    await until('the title', async () => (await run('document.title')).startsWith('SampleScene - Mein Spiel ä - J Engine'), 10)
    expect(await run('document.activeElement.id !== "typing"'), 'no field is open, but letters still go to one')
  })
  await check('an object is made from the menu and saved', async () => {
    await click('GameObject')
    await mouse('mouseMoved', await see('3D Object'))
    await click('Cube')
    await seeKeyboard()
    await key('KeyA', CTRL, 'a')
    await type('Crate')
    await key('Enter')
    await see('Box Collider')
    await until('a star for what is not saved', async () => (await run('document.title')).startsWith('SampleScene*'), 10)
    await key('KeyS', CTRL, 's')
    await until('a saved scene', async () => (await run('document.title')).startsWith('SampleScene -'), 10)
  })
  await check('the game plays and stops', async () => {
    await key('KeyP', CTRL, 'p')
    await see('Display 1')
    await run('new Promise(resolve => setTimeout(resolve, 1000))')
    await key('KeyP', CTRL, 'p')
    await see('Persp')
  })
  await check('the right button and W fly through the 3D view', async () => {
    const at = { x: 620, y: 400 }
    const before = await see('Persp')
    await mouse('mouseMoved', at)
    await mouse('mousePressed', at, { button: 'right', buttons: 2, clickCount: 1 })
    await until('a hidden pointer', () => run('document.getElementById("view").style.cursor === "none"'))
    if (shown) await until('a locked pointer', () => run('document.pointerLockElement === document.getElementById("view")'), 10)
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 })
    for (let i = 1; i < 6; i++) await mouse('mouseMoved', { x: at.x + i * 12, y: at.y + i * 4 }, { button: 'right', buttons: 2 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 })
    await mouse('mouseReleased', at, { button: 'right', buttons: 0, clickCount: 1 })
    await until('the pointer', () => run('document.getElementById("view").style.cursor === "default" && !document.pointerLockElement'), 10)
    const after = await see('Persp')
    expect(before.x === after.x && before.y === after.y, 'the window moved')
  })
  await check('text is pasted into a field, and Escape takes it back', async () => {
    // The folder shows twice: at the left and among the files.
    await see('Scenes', 2)
    await click('Search')
    await seeKeyboard()
    await run(`{ const data = new DataTransfer(); data.setData('text/plain', 'zebra'); dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true })); 0 }`)
    await gone('Scenes', 2)
    await key('Escape')
    await see('Scenes', 2)
  })
  await check('a file is made and gets another name', async () => {
    await press({ x: 700, y: 700 }, 'right')
    await see('Show in Explorer')
    await mouse('mouseMoved', await see('Create'))
    // The Inspector has a field with this name, so the menu has to be there first.
    await see('Audio Mixer')
    await click('Material')
    await seeKeyboard()
    await type('Red')
    await key('Enter')
    await see('Assets/Red.mat')
    await key('F2')
    await seeKeyboard()
    await key('KeyA', CTRL, 'a')
    await type('Blue')
    await key('Enter')
    await see('Assets/Blue.mat')
    await gone('Assets/Red.mat')
  })
  await check('written steps say when they are done, and people can go on', async () => {
    const steps = (text, quick) => Promise.race([
      run(`jengine.steps(${JSON.stringify(text)}, ${quick})`),
      new Promise((resolve, reject) => setTimeout(() => reject(Error(`the steps "${text}" never ended`)), 20000).unref())
    ])
    for (const quick of [false, true, false]) {
      expect(await steps('', quick) === '', 'no steps at all are trouble')
      expect(await steps('click "Search"\ntype zebra\nwait 0.2', quick) === '', 'the steps did not work')
      await gone('Scenes', 2)
      expect((await steps('key Escape\nfly "away"', quick)).startsWith('Step 2, fly "away": there is no such step.'), 'a wrong step is not named')
      await see('Scenes', 2)
    }
    const both = await Promise.all([steps('click "Search"\ntype scene\nwait 0.1', true), steps('see "SampleScene"\nkey Escape\nsee "Favorites"', false)])
    expect(both.join('') === '', `steps that wait for others: ${both}`)
  })
  await check('the path of a file goes to the clipboard', async () => {
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: site.address.slice(0, -1) })
    await press(await see('Blue'))
    await key('KeyC', CTRL | ALT, 'c')
    await until('the path', async () => await run('navigator.clipboard.readText()') === 'Assets/Blue.mat', 10)
  })
  if (shown) await check('the editor fills the screen and comes back', async () => {
    // F11 itself belongs to the browser, so the editor's own way is its menu.
    const flip = async () => { await click('Window'); await click('Full Screen') }
    await flip()
    await until('a full screen', () => run('document.fullscreenElement !== null'), 10)
    await see('Hierarchy')
    await flip()
    await until('the usual page', () => run('document.fullscreenElement === null'), 10)
  })
  await check('a picture of the editor is downloaded', async () => {
    const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'j-engine-downloads-'))
    try {
      await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
      await key('F12', CTRL)
      const name = await until('the file', () => fs.readdirSync(downloads).find(file => file.endsWith('.png')), 10)
      expect(/^editor \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.png$/.test(name), `the file is called ${name}`)
      const picture = await until('the whole picture', () => readPng(fs.readFileSync(path.join(downloads, name))), 10)
      const [width, height] = await run('{ const v = document.getElementById("view"); [v.width, v.height] }')
      expect(picture.width === width && picture.height === height, `the picture is ${picture.width} x ${picture.height}`)
    } finally { fs.rmSync(downloads, { recursive: true, force: true }) }
  })
  await check('the picture is as sharp as the screen', async () => {
    for (const [width, height, scale] of [[1000, 700, 1.5], [1101, 733, 1.25], [1280, 800, 1]]) {
      await chrome.resize(width, height, scale)
      const size = await until(`a picture of ${width} x ${height} at ${scale}`, async () => {
        const [w, h] = await run('{ const v = document.getElementById("view"); [v.width, v.height] }')
        return Math.abs(w - width * scale) <= 1 && Math.abs(h - height * scale) <= 1 ? [w, h] : null
      }, 10)
      expect(size, '')
    }
    await see('Hierarchy')
  })
  await check('projects and files are still there after a reload', async () => {
    // Settings are written after a short rest.
    await run('new Promise(resolve => setTimeout(resolve, 900))')
    await open()
    await click('Mein Spiel ä')
    await see('Hierarchy')
    await see('Blue')
    await see('Crate')
  })
  await check('a second tab leaves the files alone', async () => {
    const text = await run(`new Promise(resolve => {
      const other = document.body.appendChild(document.createElement('iframe'))
      other.src = 'index.html'
      const wait = setInterval(() => { const box = other.contentDocument?.getElementById('again'); if (box && !box.hidden) { clearInterval(wait); const text = other.contentDocument.getElementById('words').textContent; other.remove(); resolve(text) } }, 50)
    })`)
    expect(text.startsWith('J Engine is open in another tab'), text)
  })
} finally { await chrome.close(); site.close() }
console.log(failed ? `${failed} checks failed` : 'all checks passed')
process.exit(failed ? 1 : 0)
