// Draws with WebGPU what Blood wrote down: reads the commands of `gfx/wire.blood` and carries them
// out. Change both together. Each command is its code, how many numbers follow, and those numbers.

const FORMATS = [undefined, 'rgba8unorm', 'bgra8unorm', 'rgba8unorm-srgb', 'r8unorm', 'rgba16float', 'rg16float', 'r16float', 'r32float', 'depth32float']
const PIXEL_BYTES = [0, 4, 4, 4, 1, 8, 4, 2, 4, 4]
const FIELDS = ['float32', 'float32x2', 'float32x3', 'float32x4', 'unorm8x4', 'uint32', 'uint16x4']
const TOPOLOGIES = ['triangle-list', 'triangle-strip', 'line-list']
const CULLS = ['none', 'back', 'front']
const COMPARES = ['always', 'less', 'less-equal', 'equal', 'greater-equal', 'greater']
const ONE = { srcFactor: 'one', dstFactor: 'one' }
const OVER = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
const BLENDS = [undefined, { color: OVER, alpha: OVER }, { color: ONE, alpha: ONE }]
// What a shader reads, in the order of `SlotKind`.
const SLOTS = [
  { buffer: { type: 'uniform' } },
  { buffer: { type: 'uniform', hasDynamicOffset: true } },
  { buffer: { type: 'read-only-storage' } },
  { texture: { viewDimension: '2d' } },
  { texture: { viewDimension: '2d-array' } },
  { texture: { viewDimension: 'cube' } },
  { texture: { sampleType: 'depth', viewDimension: '2d' } },
  { texture: { sampleType: 'depth', viewDimension: '2d-array' } },
  { sampler: { type: 'filtering' } },
  { sampler: { type: 'comparison' } }
]

/** Opens the graphics card for a canvas. `trouble` is told what the card did not like. */
export async function openGpu (canvas, trouble) {
  if (!navigator.gpu) {
    throw Error(isSecureContext
      ? 'J Engine draws with WebGPU, which this browser does not have or has turned off. Use a current version of Chrome or Edge.'
      : 'Browsers allow WebGPU only on safe pages. Open this page with https, or on this computer as localhost.')
  }
  // A browser that has just started, or whose graphics part starts again, may find no card at first.
  let adapter = null
  for (let tries = 0; !adapter && tries < 5; tries++) {
    if (tries > 0) await new Promise(done => setTimeout(done, 500))
    adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  }
  if (!adapter) throw Error('This browser found no graphics card that it can use. Update the driver of the graphics card, or turn on "hardware acceleration" in the browser\'s settings.')
  const device = await adapter.requestDevice()
  device.addEventListener('uncapturederror', e => trouble(e.error.message))
  return new Gpu(canvas, device, adapter)
}

class Gpu {
  constructor (canvas, device, adapter) {
    this.device = device
    this.context = canvas.getContext('webgpu')
    this.format = navigator.gpu.getPreferredCanvasFormat()
    this.context.configure({ device, format: this.format, alphaMode: 'opaque' })
    const { vendor, architecture, description } = adapter.info ?? {}
    /** The card's name, as far as the browser tells it. */
    this.card = description || [vendor, architecture].filter(Boolean).join(' ') || 'an unnamed graphics card'
    // Everything the engine made, by its number. Number 0 is the screen.
    this.things = []
  }

  /** The screen's format as `Format.code` writes it. */
  get formatCode () { return FORMATS.indexOf(this.format) }

  /** Carries out one frame. Both arguments look straight into the program's memory. */
  draw (words, bytes) {
    const { device, things } = this
    const queue = device.queue
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length)
    const old = []
    let at = 0
    let encoder = null
    let pass = null
    const next = () => words[at++]
    const float = () => floats[at++]
    const text = () => { const n = next(); return String.fromCharCode(...words.subarray(at, at += n)) }
    const view = (id, mip, layer) => id === 0
      ? this.context.getCurrentTexture().createView()
      : things[id].createView({ dimension: '2d', baseMipLevel: mip, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 })

    while (at < words.length) {
      const code = next()
      const end = next() + at
      switch (code) {
        case 1: { // MakeBuffer
          const id = next()
          const usage = [GPUBufferUsage.VERTEX, GPUBufferUsage.INDEX, GPUBufferUsage.UNIFORM, GPUBufferUsage.STORAGE][next()]
          things[id] = device.createBuffer({ size: next(), usage: usage | GPUBufferUsage.COPY_DST })
          break
        }
        case 2: { // MakeTexture
          const [id, width, height, layers, mipLevelCount, sampleCount, format, target] = words.subarray(at, end)
          const drawn = target ? GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC : 0
          things[id] = device.createTexture({
            size: [width, height, layers], mipLevelCount, sampleCount, format: FORMATS[format],
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | drawn
          })
          things[id].pixelBytes = PIXEL_BYTES[format]
          break
        }
        case 3: { // MakeSampler
          const [id, smooth, repeat, mips, compares, anisotropy] = words.subarray(at, end)
          const filter = smooth ? 'linear' : 'nearest'
          const address = repeat ? 'repeat' : 'clamp-to-edge'
          things[id] = device.createSampler({
            magFilter: filter, minFilter: filter, mipmapFilter: filter, addressModeU: address, addressModeV: address, addressModeW: address,
            lodMaxClamp: mips ? 32 : 0, compare: compares ? 'less-equal' : undefined, maxAnisotropy: smooth ? Math.min(Math.max(anisotropy, 1), 16) : 1
          })
          break
        }
        case 4: { // MakeShader
          const [id, from, size] = words.subarray(at, end)
          things[id] = device.createShaderModule({ code: new TextDecoder().decode(bytes.slice(from, from + size)) })
          break
        }
        case 5: { // MakeLayout
          const id = next()
          const entries = []
          const kinds = []
          while (at < end) {
            const kind = next()
            const seen = next()
            kinds.push(kind)
            entries.push({ binding: entries.length, visibility: (seen & 1 ? GPUShaderStage.VERTEX : 0) | (seen & 2 ? GPUShaderStage.FRAGMENT : 0), ...SLOTS[kind] })
          }
          things[id] = device.createBindGroupLayout({ entries })
          things[id].kinds = kinds
          break
        }
        case 6: { // MakeGroup
          const id = next()
          const layout = things[next()]
          const entries = []
          while (at < end) {
            const [kind, thing, offset, size] = words.subarray(at, at += 4)
            const dimension = SLOTS[layout.kinds[entries.length]].texture?.viewDimension
            const resource = kind === 0 ? { buffer: things[thing], offset, size } : kind === 1 ? things[thing].createView({ dimension }) : things[thing]
            entries.push({ binding: entries.length, resource })
          }
          things[id] = device.createBindGroup({ layout, entries })
          break
        }
        case 7: { // MakePipeline
          const id = next()
          const module = things[next()]
          const vertex = text()
          const fragment = text()
          const bindGroupLayouts = []
          for (let n = next(); n > 0; n--) bindGroupLayouts.push(things[next()])
          const buffers = []
          let shaderLocation = 0
          for (let n = next(); n > 0; n--) {
            const buffer = { arrayStride: next(), stepMode: next() ? 'instance' : 'vertex', attributes: [] }
            for (let f = next(); f > 0; f--) buffer.attributes.push({ shaderLocation: shaderLocation++, format: FIELDS[next()], offset: next() })
            buffers.push(buffer)
          }
          const topology = TOPOLOGIES[next()]
          const cullMode = CULLS[next()]
          const color = FORMATS[next()]
          const blend = BLENDS[next()]
          const depth = FORMATS[next()]
          const depthWriteEnabled = next() === 1
          const depthCompare = COMPARES[next()]
          const depthBias = next() | 0
          const depthBiasSlopeScale = float()
          things[id] = device.createRenderPipeline({
            layout: device.createPipelineLayout({ bindGroupLayouts }),
            vertex: { module, entryPoint: vertex, buffers },
            fragment: fragment ? { module, entryPoint: fragment, targets: color ? [{ format: color, blend }] : [] } : undefined,
            primitive: { topology, cullMode, stripIndexFormat: topology === 'triangle-strip' ? 'uint32' : undefined },
            depthStencil: depth ? { format: depth, depthWriteEnabled, depthCompare, depthBias, depthBiasSlopeScale } : undefined,
            multisample: { count: next() }
          })
          break
        }
        case 8: { // Write
          const [buffer, to, from, size] = words.subarray(at, end)
          queue.writeBuffer(things[buffer], to, bytes, from, size)
          break
        }
        case 9: { // Paint
          const [id, mipLevel, z, x, y, width, height, from, size] = words.subarray(at, end)
          const texture = things[id]
          queue.writeTexture({ texture, mipLevel, origin: [x, y, z] }, bytes.subarray(from, from + size), { bytesPerRow: width * texture.pixelBytes, rowsPerImage: height }, [width, height])
          break
        }
        case 10: { // Begin
          const colorAttachments = []
          if (next()) {
            const target = view(next(), next(), next())
            const clear = next()
            const clearValue = [float(), float(), float(), float()]
            const resolves = next()
            const to = next()
            colorAttachments.push({ view: target, loadOp: clear ? 'clear' : 'load', clearValue, storeOp: 'store', resolveTarget: resolves ? view(to, 0, 0) : undefined })
          }
          let depthStencilAttachment
          if (next()) {
            const target = view(next(), 0, next())
            const clear = next()
            depthStencilAttachment = { view: target, depthLoadOp: clear ? 'clear' : 'load', depthClearValue: float(), depthStoreOp: 'store' }
          }
          encoder ??= device.createCommandEncoder()
          pass = encoder.beginRenderPass({ colorAttachments, depthStencilAttachment })
          break
        }
        case 11: pass.end(); break
        case 12: pass.setPipeline(things[next()]); break
        case 13: { const index = next(); const group = things[next()]; pass.setBindGroup(index, group, at < end ? [next()] : []); break }
        case 14: pass.setVertexBuffer(next(), things[next()], next()); break
        case 15: pass.setIndexBuffer(things[next()], 'uint32', next()); break
        case 16: pass.setViewport(float(), float(), float(), float(), 0, 1); break
        case 17: pass.setScissorRect(next(), next(), next(), next()); break
        case 18: pass.draw(next(), next(), next(), next()); break
        case 19: pass.drawIndexed(next(), next(), next(), next() | 0, next()); break
        case 20: { const id = next(); old.push(things[id]); things[id] = undefined; break }
        default: throw Error('The page does not know drawing command ' + code + '. Its files are from different versions of J Engine.')
      }
      at = end
    }
    if (encoder) queue.submit([encoder.finish()])
    // The card finishes the frame before it lets go of these.
    for (const thing of old) thing?.destroy?.()
  }

  /** Reads a texture that passes drew into, as RGBA pixels. */
  async read (id) {
    const { device } = this
    const texture = this.things[id]
    const { width, height, format } = texture
    const bytesPerRow = Math.ceil(width * 4 / 256) * 256
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
    const encoder = device.createCommandEncoder()
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height])
    device.queue.submit([encoder.finish()])
    await buffer.mapAsync(GPUMapMode.READ)
    const rows = new Uint8Array(buffer.getMappedRange())
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) pixels.set(rows.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4)
    buffer.destroy()
    if (format === 'bgra8unorm') for (let i = 0; i < pixels.length; i += 4) { const blue = pixels[i]; pixels[i] = pixels[i + 2]; pixels[i + 2] = blue }
    return new ImageData(pixels, width, height)
  }
}
