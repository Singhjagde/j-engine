// What only the editor shows: the grid, lines, handles and the edge around chosen things.

struct View {
    see: mat4x4f,
    // w is 1 without perspective.
    eye: vec4f,
    // w is the size of the picture in pixels.
    right: vec4f,
    up: vec4f,
    ahead: vec4f,
    // How strong the lines are, the size of one square, how far it is on the way to ten times that, and
    // how far the grid reaches.
    grid: vec4f,
    // Which plane holds the grid: 1 at x, y or z. w is where it cuts that axis.
    plane: vec4f,
    grid_color: vec4f,
    // The lines around chosen things, and around what is inside them.
    edge: vec4f,
    inner_edge: vec4f,
}

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var mask: texture_2d<f32>;

struct Ray {
    @builtin(position) screen: vec4f,
    @location(0) start: vec3f,
    @location(1) way: vec3f,
}

@vertex fn vs_grid(@builtin(vertex_index) i: u32) -> Ray {
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
    let side = view.right.xyz * p.x + view.up.xyz * p.y;
    // Without perspective every ray goes straight ahead, from its own place.
    if (view.eye.w > 0.5) { return Ray(vec4f(p, 0.5, 1.0), view.eye.xyz + side, view.ahead.xyz); }
    return Ray(vec4f(p, 0.5, 1.0), view.eye.xyz, view.ahead.xyz + side);
}

// How much of a grid line covers this pixel, for lines every `step` meters.
fn lines(at: vec2f, step: f32) -> f32 {
    let g = at / step;
    let w = max(fwidth(g), vec2f(0.000001));
    let d = abs(fract(g - 0.5) - 0.5) / w;
    let near = 1.0 - clamp(d, vec2f(0.0), vec2f(1.0));
    // Lines that are closer together than two pixels would flicker, so they fade.
    let fade = 1.0 - clamp(w * 2.0 - 0.4, vec2f(0.0), vec2f(1.0));
    return max(near.x * fade.x, near.y * fade.y);
}

struct Drawn {
    @location(0) color: vec4f,
    @builtin(frag_depth) depth: f32,
}

@fragment fn fs_grid(r: Ray) -> Drawn {
    let along = dot(r.way, view.plane.xyz);
    let t = (view.plane.w - dot(r.start, view.plane.xyz)) / select(along, 0.000001, abs(along) < 0.000001);
    let hit = r.start + r.way * t;
    var at = hit.xz;
    if (view.plane.x > 0.5) { at = hit.zy; }
    if (view.plane.z > 0.5) { at = hit.xy; }
    let step = view.grid.y;
    let grown = view.grid.z;
    let much = max(lines(at, step) * 0.5 * (1.0 - grown), max(lines(at, step * 10.0) * mix(1.0, 0.5, grown), lines(at, step * 100.0)));
    let away = length(hit - view.eye.xyz);
    let fade = select(1.0 - smoothstep(view.grid.w * 0.15, view.grid.w, away), 1.0, view.eye.w > 0.5);
    let p = view.see * vec4f(hit, 1.0);
    let shows = select(0.0, 1.0, t > 0.0);
    let a = much * fade * view.grid.x * shows;
    return Drawn(vec4f(view.grid_color.rgb * a, a), clamp(p.z / max(p.w, 0.00001), 0.0, 1.0) * shows);
}

// The edge around chosen things, and around what is inside them.
@fragment fn fs_edge(r: Ray) -> @location(0) vec4f {
    let at = vec2i(r.screen.xy);
    let last = vec2i(textureDimensions(mask)) - 1;
    let here = textureLoad(mask, at, 0).rg;
    var most = vec2f(0.0);
    for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
        let d = f32(x * x + y * y);
        if (d > 5.0) { continue; }
        let m = textureLoad(mask, clamp(at + vec2i(x, y), vec2i(0), last), 0).rg;
        most = max(most, m * clamp(2.4 - sqrt(d), 0.0, 1.0));
    } }
    // Only around the whole, not between its parts.
    let edge = max(most - max(here.r, here.g), vec2f(0.0));
    if (edge.r >= edge.g) { return vec4f(view.edge.rgb, 1.0) * edge.r * view.edge.a; }
    return vec4f(view.inner_edge.rgb, 1.0) * edge.g * view.inner_edge.a;
}

struct Painted {
    @builtin(position) screen: vec4f,
    @location(0) color: vec4f,
    @location(1) across: f32,
}

// A line with a width in pixels, drawn as two triangles that always face the camera.
@vertex fn vs_line(@builtin(vertex_index) i: u32, @location(0) a: vec3f, @location(1) b: vec3f, @location(2) color: vec4f, @location(3) width: f32) -> Painted {
    var p = view.see * vec4f(a, 1.0);
    var q = view.see * vec4f(b, 1.0);
    // What is behind the camera is cut off.
    let least = 0.01;
    if (p.w < least && q.w < least) { return Painted(vec4f(0.0, 0.0, 0.0, 1.0), vec4f(0.0), 0.0); }
    if (p.w < least) { p = mix(q, p, (q.w - least) / (q.w - p.w)); }
    if (q.w < least) { q = mix(p, q, (p.w - least) / (p.w - q.w)); }
    let half_size = vec2f(view.right.w, view.up.w) * 0.5;
    let p2 = p.xy / p.w * half_size;
    let q2 = q.xy / q.w * half_size;
    let way = q2 - p2;
    let long = max(length(way), 0.0001);
    let side = vec2f(-way.y, way.x) / long;
    let end = i == 1u || i == 2u || i == 4u;
    let up = select(-1.0, 1.0, i == 2u || i == 4u || i == 5u);
    let reach = width * 0.5 + 0.75;
    let c = select(p, q, end);
    let out = select(p2, q2, end) + side * up * reach;
    // A little closer than the surface that it lies on.
    return Painted(vec4f(out / half_size * c.w, c.z * 1.0006 + 0.000001 * c.w, c.w), color, up * reach);
}

@fragment fn fs_line(p: Painted, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let a = p.color.a * clamp(1.0 - (abs(p.across) - 0.75 + 0.75 * fwidth(p.across)) * 0.6, 0.0, 1.0);
    return vec4f(p.color.rgb * a, a);
}
// The part of a line that something covers stays as a hint.
@fragment fn fs_hidden(p: Painted) -> @location(0) vec4f { return vec4f(p.color.rgb, 1.0) * p.color.a * 0.18; }

struct Solid {
    @builtin(position) screen: vec4f,
    @location(0) color: vec4f,
    @location(1) normal: vec3f,
}

// Handles and other simple shapes in one color, a little darker at their sides.
@vertex fn vs_solid(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) x: vec4f, @location(4) y: vec4f, @location(5) z: vec4f, @location(6) color: vec4f, @location(7) more: vec4f) -> Solid {
    let p = vec4f(at, 1.0);
    let n = vec3f(dot(x.xyz, normal), dot(y.xyz, normal), dot(z.xyz, normal));
    return Solid(view.see * vec4f(dot(x, p), dot(y, p), dot(z, p), 1.0), color, n);
}

@fragment fn fs_solid(s: Solid) -> @location(0) vec4f {
    let size = length(s.normal);
    var shade = 1.0;
    if (size > 0.0) { shade = mix(0.62, 1.0, clamp(abs(dot(s.normal / size, view.ahead.xyz)) * 1.15, 0.0, 1.0)); }
    return vec4f(s.color.rgb * shade * s.color.a, s.color.a);
}
