// The light of 2D lights, drawn as the camera sees it into a picture that the sprites read later, and
// the places where sprite masks are.

struct View { see: mat4x4f }

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var smoothly: sampler;
// For every light with shadows a row: how far the nearest thing in the way is, all around the light.
@group(0) @binding(3) var rows: texture_2d<f32>;

// How many directions a row has.
const AROUND: f32 = 2048.0;

struct Corner {
    @location(0) at: vec3f,
    @location(1) normal: vec3f,
    @location(2) uv: vec2f,
    @location(3) x: vec4f,
    @location(4) y: vec4f,
    @location(5) z: vec4f,
    // The light, and what it is: 0 for a spot, 1 for a shape, 2 for a picture, 3 for a mask.
    @location(6) tint: vec4f,
    // For a spot its inner radius and half its inner and outer angle, in parts of the whole and in radians.
    // For the others nothing. w is how steeply it gets weaker.
    @location(7) more: vec4f,
    // The part of a picture, or for shadows: the row or -1, how dark they are, how soft, and how far the light reaches.
    @location(8) cut: vec4f,
}

struct Point {
    @builtin(position) screen: vec4f,
    // Where it is on the plane of the lights, seen from the middle of the light.
    @location(0) away: vec2f,
    @location(1) within: vec2f,
    @location(2) uv: vec2f,
    @location(3) @interpolate(flat) tint: vec4f,
    @location(4) @interpolate(flat) more: vec4f,
    @location(5) @interpolate(flat) cut: vec4f,
}

@vertex fn vs(c: Corner) -> Point {
    let p = vec4f(c.at, 1.0);
    let at = vec3f(dot(c.x, p), dot(c.y, p), dot(c.z, p));
    var out: Point;
    out.screen = view.see * vec4f(at, 1.0);
    out.away = at.xy - vec2f(c.x.w, c.y.w);
    out.within = c.at.xy * 2.0;
    out.uv = c.uv;
    if (c.tint.w > 1.5) { out.uv = mix(c.cut.xy, c.cut.zw, c.uv); }
    out.tint = c.tint;
    out.more = c.more;
    out.cut = c.cut;
    return out;
}

fn nearest_in(row: i32, place: i32) -> f32 {
    let b = textureLoad(rows, vec2i(place & 2047, row), 0).rgb;
    return dot(b, vec3f(255.0 * 65536.0, 255.0 * 256.0, 255.0)) / 16777215.0;
}

// How much light gets past the nearest thing in one direction, between two directions of the row.
fn passes(row: i32, place: f32, far: f32) -> f32 {
    let low = floor(place);
    let a = select(0.0, 1.0, far <= nearest_in(row, i32(low)));
    let b = select(0.0, 1.0, far <= nearest_in(row, i32(low) + 1));
    return mix(a, b, place - low);
}

fn shadow(p: Point) -> f32 {
    let row = i32(p.cut.x + select(-0.5, 0.5, p.cut.x >= 0.0));
    if (row < 0) { return 1.0; }
    let far = length(p.away) / max(p.cut.w, 0.0001) - 0.0015;
    if (far <= 0.0) { return 1.0; }
    let place = (atan2(p.away.y, p.away.x) / 6.283185307 + 0.5) * AROUND - 0.5;
    var light = 0.0;
    if (p.cut.z <= 0.001) { light = passes(row, place, far); } else {
        // Edges get softer the further the shadow is from what throws it.
        let most = p.cut.z * 0.09 * AROUND;
        var near = 0.0;
        var hits = 0.0;
        for (var i = -4; i <= 4; i++) {
            let d = nearest_in(row, i32(round(place + f32(i) * most * 0.25)));
            if (d < far) { near += d; hits += 1.0; }
        }
        if (hits == 0.0) { light = 1.0; } else {
            near /= hits;
            let wide = clamp(most * (far - near) / far, 1.0, most);
            for (var i = -8; i <= 8; i++) { light += passes(row, place + f32(i) * wide / 8.0, far); }
            light /= 17.0;
        }
    }
    return 1.0 - p.cut.y * (1.0 - light);
}

@fragment fn fs(p: Point) -> @location(0) vec4f {
    var strength = 1.0;
    var color = p.tint.rgb;
    if (p.tint.w < 0.5) {
        let far = length(p.within);
        if (far >= 1.0) { discard; }
        let out = clamp((1.0 - far) / max(1.0 - p.more.x, 0.0001), 0.0, 1.0);
        // The light shines along y.
        let turned = acos(clamp(p.within.y / max(far, 0.000001), -1.0, 1.0));
        var side = 1.0;
        if (p.more.z < 3.14159) { side = clamp((p.more.z - turned) / max(p.more.z - p.more.y, 0.0001), 0.0, 1.0); }
        strength = pow(out, 1.0 + 2.0 * p.more.w) * pow(side, 1.0 + 2.0 * p.more.w) * shadow(p);
    } else if (p.tint.w < 1.5) {
        strength = pow(clamp(p.uv.x, 0.0, 1.0), 1.0 + 2.0 * p.more.w) * shadow(p);
    } else {
        let c = textureSampleLevel(picture, smoothly, p.uv, 0.0);
        color *= c.rgb;
        strength = c.a;
    }
    // As blending wants it, for lights that cover others.
    return vec4f(color * strength, clamp(strength, 0.0, 1.0));
}

// 1 where a mask is.
@fragment fn fs_mask(p: Point) -> @location(0) vec4f {
    if (textureSampleLevel(picture, smoothly, p.uv, 0.0).a < p.more.x) { discard; }
    return vec4f(1.0);
}
