// Reads .png files and tells how much two pictures differ, without any package.
import zlib from 'node:zlib'

/** The pixels of a .png file with 8 bits for each color, as RGBA. */
export function readPng (file) {
  if (file.readUInt32BE(0) !== 0x89504e47) throw Error('this is not a .png file')
  let width = 0
  let height = 0
  let channels = 4
  const data = []
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at)
    const kind = file.toString('latin1', at + 4, at + 8)
    const body = file.subarray(at + 8, at + 8 + size)
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      channels = { 2: 3, 6: 4 }[body[9]]
      if (body[8] !== 8 || !channels || body[12]) throw Error('this kind of .png file is not supported')
    }
    if (kind === 'IDAT') data.push(body)
    at += size + 12
  }
  const raw = zlib.inflateSync(Buffer.concat(data))
  const row = width * channels
  const lines = Buffer.alloc(row * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]
    for (let i = 0; i < row; i++) {
      const left = i >= channels ? lines[y * row + i - channels] : 0
      const up = y > 0 ? lines[(y - 1) * row + i] : 0
      const corner = y > 0 && i >= channels ? lines[(y - 1) * row + i - channels] : 0
      const guess = left + up - corner
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)]
      const add = [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][filter]
      lines[y * row + i] = raw[y * (row + 1) + 1 + i] + add
    }
  }
  const pixels = Buffer.alloc(width * height * 4, 255)
  for (let i = 0; i < width * height; i++) lines.copy(pixels, i * 4, i * channels, (i + 1) * channels)
  return { width, height, pixels }
}

/** The share of pixels, from 0 to 1, in which some color differs by more than `least` of 255. */
export function difference (a, b, least = 24) {
  if (a.width !== b.width || a.height !== b.height) return 1
  let count = 0
  for (let i = 0; i < a.pixels.length; i += 4) {
    if (Math.max(Math.abs(a.pixels[i] - b.pixels[i]), Math.abs(a.pixels[i + 1] - b.pixels[i + 1]), Math.abs(a.pixels[i + 2] - b.pixels[i + 2])) > least) count++
  }
  return count / (a.width * a.height)
}
