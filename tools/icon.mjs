// Draws assets/icons/logo.svg in the sizes that Windows shows, and writes apps/desktop/icon.ico.
// Usage: node tools/icon.mjs   (only after a change of the logo)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openChrome } from './chrome.mjs'

const home = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const logo = fs.readFileSync(path.join(home, 'assets', 'icons', 'logo.svg')).toString('base64')
const chrome = await openChrome({ software: true })
try {
  const pictures = []
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) {
    const png = await chrome.run(`(async () => {
      const picture = new Image(${size}, ${size})
      picture.src = 'data:image/svg+xml;base64,${logo}'
      await picture.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = ${size}
      canvas.getContext('2d').drawImage(picture, 0, 0, ${size}, ${size})
      return canvas.toDataURL('image/png').split(',')[1]
    })()`)
    pictures.push({ size, bytes: Buffer.from(png, 'base64') })
  }
  const head = Buffer.alloc(6 + 16 * pictures.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let at = head.length
  pictures.forEach(({ size, bytes }, i) => {
    const line = 6 + 16 * i
    head[line] = head[line + 1] = size % 256 // 0 stands for 256
    head.writeUInt16LE(1, line + 4)
    head.writeUInt16LE(32, line + 6)
    head.writeUInt32LE(bytes.length, line + 8)
    head.writeUInt32LE(at, line + 12)
    at += bytes.length
  })
  fs.writeFileSync(path.join(home, 'apps', 'desktop', 'icon.ico'), Buffer.concat([head, ...pictures.map(p => p.bytes)]))
  console.log(`apps/desktop/icon.ico: ${pictures.length} sizes, ${at} bytes`)
} finally { await chrome.close() }
