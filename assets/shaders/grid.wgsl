// The empty 3D view: sky, ground and an endless grid with colored axes.

struct View {
    // Where the camera is. Right and up reach from the middle of the picture to its edges.
    eye: vec4f,
    right: vec4f,
    up: vec4f,
    ahead: vec4f,
    sky_top: vec4f,
    sky_edge: vec4f,
    ground_edge: vec4f,
    ground_bottom: vec4f,
    // Grid line opacity, size of one square, 1 when the view has no perspective, 1 when the grid shows.
    grid: vec4f,
    // Which plane holds the grid: 1 at x, y or z. Then how far the squares are on their way to
    // squares ten times as large.
    normal: vec4f,
}

@group(0) @binding(0) var<uniform> view: View;

struct Pixel {
    @builtin(position) at: vec4f,
    @location(0) start: vec3f,
    @location(1) ray: vec3f,
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> Pixel {
    // One triangle that covers the whole view.
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
    let side = view.right.xyz * p.x + view.up.xyz * p.y;
    // Without perspective every ray goes straight ahead, from its own place.
    if view.grid.z > 0.5 { return Pixel(vec4f(p, 0.0, 1.0), view.eye.xyz + side, view.ahead.xyz); }
    return Pixel(vec4f(p, 0.0, 1.0), view.eye.xyz, view.ahead.xyz + side);
}

// How much of a grid line covers this pixel, for lines every `step` meters.
fn lines(at: vec2f, step: f32, width: f32) -> f32 {
    let g = at / step;
    let w = max(fwidth(g), vec2f(0.000001));
    let d = abs(fract(g - 0.5) - 0.5) / w;
    let near = 1.0 - clamp(d - (width - 1.0) * 0.5, vec2f(0.0), vec2f(1.0));
    // Lines that are closer together than two pixels would flicker, so they fade.
    let fade = 1.0 - clamp(w * 2.0 - 0.4, vec2f(0.0), vec2f(1.0));
    return max(near.x * fade.x, near.y * fade.y);
}

@fragment fn fs(in: Pixel) -> @location(0) vec4f {
    let dir = normalize(in.ray);
    let up = clamp(dir.y, -1.0, 1.0);
    let sky = mix(view.sky_edge.rgb, view.sky_top.rgb, pow(clamp(up, 0.0, 1.0), 0.5));
    let ground = mix(view.ground_edge.rgb, view.ground_bottom.rgb, pow(clamp(-up, 0.0, 1.0), 0.35));
    var color = mix(ground, sky, smoothstep(-0.002, 0.002, up));
    if view.grid.z > 0.5 { color = view.ground_bottom.rgb; }

    let along = dot(in.ray, view.normal.xyz);
    let t = -dot(in.start, view.normal.xyz) / select(along, 0.000001, abs(along) < 0.000001);
    let hit = in.start + in.ray * t;
    // The same point times `along`. It changes evenly over the screen, so its size next to its change
    // from pixel to pixel is the distance to an axis in pixels, right up to the horizon.
    let even = in.start * along - in.ray * dot(in.start, view.normal.xyz);
    // The two directions that lie in the grid's plane.
    var at = hit.xz;
    var off = even.xz;
    if view.normal.x > 0.5 { at = hit.zy; off = even.zy; }
    if view.normal.z > 0.5 { at = hit.xy; off = even.xy; }
    let step = view.grid.y;
    let grown = view.normal.w;
    let small = lines(at, step, 1.0) * 0.45 * (1.0 - grown);
    let middle = lines(at, step * 10.0, 1.0) * mix(1.0, 0.45, grown);
    let big = lines(at, step * 100.0, 1.0);
    let reach = step * pow(10.0, grown);
    let change = max(sqrt(dpdx(off) * dpdx(off) + dpdy(off) * dpdy(off)), vec2f(0.000001));
    let axis = 1.0 - clamp(abs(off) / change - 0.6, vec2f(0.0), vec2f(1.0));

    if view.grid.w > 0.5 && (t > 0.0 || view.grid.z > 0.5) {
        let away = length(hit - view.eye.xyz);
        let fade = select(1.0 - smoothstep(reach * 40.0, reach * 400.0, away), 1.0, view.grid.z > 0.5);
        color = mix(color, vec3f(0.75), max(small, max(middle, big)) * view.grid.x * fade);
        let red = vec3f(0.96, 0.20, 0.32);
        let green = vec3f(0.53, 0.84, 0.01);
        let blue = vec3f(0.16, 0.55, 0.96);
        // The line where the second direction is 0 runs along the first one.
        var first = red;
        var second = blue;
        if view.normal.x > 0.5 { first = blue; second = green; }
        if view.normal.z > 0.5 { first = red; second = green; }
        color = mix(color, first, axis.y * 0.9);
        color = mix(color, second, axis.x * 0.9);
    }
    return vec4f(color, 1.0);
}
