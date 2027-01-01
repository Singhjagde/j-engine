// Lets the desktop program and the page work through the steps in tests/steps, without a window, and
// compares what they show with the pictures in tests/pictures.
// Usage: node tools/pictures_test.mjs [--desktop PROGRAM] [--page FOLDER] [--software] [--make]
// --make saves the desktop program's pictures as the new ones. Look at them before you commit them.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { openChrome, serve, until } from './chrome.mjs'
import { difference, readPng } from './png.mjs'

// Cards round edges and thin lines a little differently, so this share of the pixels may differ.
const ALLOWED = 0.0005

const home = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1] }
const make = process.argv.includes('--make')
const desktop = option('--desktop')
const page = option('--page')
if (!desktop && !page) { console.log('Name what to test: --desktop PROGRAM, --page FOLDER or both'); process.exit(1) }

const { remark, ...pictures } = JSON.parse(fs.readFileSync(path.join(home, 'tests', 'pictures.json'), 'utf8'))
const stepsOf = name => path.join(home, 'tests', 'steps', name + '.txt')
const wanted = name => path.join(home, 'tests', 'pictures', name + '.png')
let failed = 0

/** Writes a picture where people can look at it, and compares it. */
function judge (host, name, png) {
  const file = path.join(home, 'bin', 'pictures', `${name} ${host}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, png)
  if (make && host === 'desktop') fs.writeFileSync(wanted(name), png)
  const [is, should] = [readPng(png), readPng(fs.readFileSync(wanted(name)))]
  if (is.width === should.width) {
    for (const [left, top, width, height] of pictures[name].skip) {
      for (let y = top; y < top + height; y++) should.pixels.copy(is.pixels, (y * is.width + left) * 4, (y * is.width + left) * 4, (y * is.width + left + width) * 4)
    }
  }
  const share = difference(is, should)
  const good = share <= ALLOWED
  if (!good) failed++
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${name} on the ${host}: ${(share * 100).toFixed(3)} % of the pixels differ${good ? '' : `; look at ${file}`}`)
}

async function testDesktop () {
  await Promise.all(Object.entries(pictures).map(async ([name, { width, height, scale }]) => {
    const file = path.join(home, 'bin', 'pictures', `${name} desktop.png`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.rmSync(file, { force: true })
    await promisify(execFile)(path.resolve(desktop), ['--hidden', '--memory', '--size', `${width / scale}x${height / scale}`, '--scale', String(scale), '--steps', stepsOf(name), '--shot', file])
    judge('desktop', name, fs.readFileSync(file))
  }))
}

async function testPage () {
  const site = await serve(page)
  const chrome = await openChrome({ software: process.argv.includes('--software') })
  try {
    for (const [name, { width, height, scale }] of Object.entries(pictures)) {
      await chrome.resize(width / scale, height / scale, scale)
      await chrome.open(site.address + '?memory')
      await until('the editor', () => chrome.run(`globalThis.jengine && location.search === '?memory' ? jengine.ready.then(() => document.getElementById('view').width === ${width}) : false`))
      const trouble = await chrome.run(`jengine.steps(${JSON.stringify(fs.readFileSync(stepsOf(name), 'utf8') + '\nshot "end"')}, true)`)
      if (trouble) throw Error(`${name}: ${trouble}`)
      const png = await until('the picture', () => chrome.run(`(async () => {
        const picture = jengine.pictures.get('end')
        if (!picture) return ''
        jengine.pictures.delete('end')
        const canvas = new OffscreenCanvas(picture.width, picture.height)
        canvas.getContext('2d').putImageData(picture, 0, 0)
        const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
        let text = ''
        for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
        return btoa(text)
      })()`))
      judge('page', name, Buffer.from(png, 'base64'))
      const troubles = [...await chrome.run('jengine.troubles'), ...chrome.troubles]
      if (troubles.length) throw Error(`${name}: the page reported: ${troubles.join('; ')}`)
    }
  } finally { await chrome.close(); site.close() }
}

if (desktop) await testDesktop()
if (page) await testPage()
console.log(failed ? `${failed} pictures are different` : 'all pictures match')
process.exit(failed ? 1 : 0)
