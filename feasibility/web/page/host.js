// Browser side of the web probe: gives the Blood module WebGPU and reports what was drawn.
const say = line => { document.getElementById('log').textContent += line + '\n' }
const errors = []

async function run() {
    // A browser that has just started may find no card at first.
    let adapter = null
    for (let tries = 0; navigator.gpu && !adapter && tries < 10; tries++) {
        if (tries > 0) await new Promise(done => setTimeout(done, 500))
        adapter = await navigator.gpu.requestAdapter()
    }
    if (!adapter) return { error: navigator.gpu ? 'no WebGPU adapter' : 'this browser has no WebGPU' }
    const device = await adapter.requestDevice()
    device.lost.then(info => errors.push(`graphics lost (${info.reason}): ${info.message}`))
    device.addEventListener('uncapturederror', e => errors.push(e.error.message))
    const canvas = document.getElementById('view')
    const context = canvas.getContext('webgpu')
    const format = 'rgba8unorm'
    context.configure({ device, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC, alphaMode: 'opaque' })

    let memory
    let readback
    const things = [null]
    const keep = thing => things.push(thing) - 1
    const width = canvas.width, height = canvas.height, row = Math.ceil(width * 4 / 256) * 256
    const env = {
        gpu_pipeline(at, size) {
            const code = new TextDecoder().decode(new Uint8Array(memory.buffer, at >>> 0, Number(size)).slice())
            const module = device.createShaderModule({ code })
            const buffers = [{ arrayStride: 20, attributes: [
                { shaderLocation: 0, offset: 0, format: 'float32x2' }, { shaderLocation: 1, offset: 8, format: 'float32x3' }] }]
            return keep(device.createRenderPipeline({
                layout: 'auto', vertex: { module, entryPoint: 'vs', buffers }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } }))
        },
        gpu_vertices(at, count) {
            const data = new Float32Array(memory.buffer, at >>> 0, Number(count)).slice()
            const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
            device.queue.writeBuffer(buffer, 0, data)
            return keep(buffer)
        },
        gpu_draw(pipeline, vertices, count, r, g, b) {
            const texture = context.getCurrentTexture()
            const encoder = device.createCommandEncoder()
            const pass = encoder.beginRenderPass({ colorAttachments: [
                { view: texture.createView(), clearValue: { r, g, b, a: 1 }, loadOp: 'clear', storeOp: 'store' }] })
            pass.setPipeline(things[pipeline])
            pass.setVertexBuffer(0, things[vertices])
            pass.draw(count)
            pass.end()
            readback = device.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
            encoder.copyTextureToBuffer({ texture }, { buffer: readback, bytesPerRow: row }, { width, height })
            device.queue.submit([encoder.finish()])
        },
    }
    // The C library asks for a clock and an exit that the probe never needs.
    const wasi_snapshot_preview1 = new Proxy({}, { get: (_, name) => () => { throw new Error('unexpected system call ' + String(name)) } })
    const { instance } = await WebAssembly.instantiateStreaming(fetch('web.wasm'), { env, wasi_snapshot_preview1 })
    const blood = instance.exports
    memory = blood.memory
    blood.__wasm_call_ctors?.()

    blood.web_triangle()
    await readback.mapAsync(GPUMapMode.READ)
    const pixels = new Uint8Array(readback.getMappedRange())
    const at = (x, y) => [...pixels.slice(y * row + x * 4, y * row + x * 4 + 3)]
    let background = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y).join() === '13,13,51') background++
    const started = performance.now()
    const box = blood.web_drop_box(240)
    return {
        adapter: [adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description].filter(Boolean).join(' '),
        triangle: 1 - background / (width * height), top: at(200, 36), left: at(48, 266), right: at(352, 266), corner: at(2, 2),
        box, physicsMs: +(performance.now() - started).toFixed(1), damaged: blood.web_memory_mix(20), errors,
    }
}

window.result = await run().catch(e => ({ error: String(e), errors }))
say(JSON.stringify(window.result, null, 1))
