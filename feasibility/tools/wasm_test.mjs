// Runs the browser module in Node, without graphics: physics and shared memory only.
// Usage: node tools/wasm_test.mjs out/web/web.wasm
import fs from 'node:fs'
const module = new WebAssembly.Module(fs.readFileSync(process.argv[2]))
let failed = false
for (const [name, run, ok] of [
    ['the box rests on the floor', blood => blood.web_drop_box(240), y => Math.abs(y - 0.5) < 0.02],
    ['Blood and C share memory safely', blood => blood.web_memory_mix(40), damaged => damaged === 0],
]) {
    const imports = {}
    for (const i of WebAssembly.Module.imports(module)) (imports[i.module] ??= {})[i.name] = () => { throw new Error('unexpected call to ' + i.name) }
    const blood = new WebAssembly.Instance(module, imports).exports
    let value
    try { blood.__wasm_call_ctors?.(); value = run(blood) } catch (e) { value = String(e) }
    const good = ok(value)
    failed ||= !good
    console.log(good ? 'ok  ' : 'FAIL', name, value)
}
process.exit(failed ? 1 : 0)
