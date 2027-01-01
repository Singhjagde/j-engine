// How far the closest thing is from a light, for shadows. Nothing but depth is written.

struct Light { see: mat4x4f }

@group(0) @binding(0) var<uniform> light: Light;

@vertex fn vs(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) x: vec4f, @location(4) y: vec4f, @location(5) z: vec4f) -> @builtin(position) vec4f {
    let p = vec4f(at, 1.0);
    var out = light.see * vec4f(dot(x, p), dot(y, p), dot(z, p), 1.0);
    // What lies behind the light's picture still throws its shadow into it.
    if (out.w == 1.0) { out.z = max(out.z, 0.0); }
    return out;
}
