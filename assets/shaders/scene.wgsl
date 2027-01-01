// Everything that a camera sees: surfaces in light and shadow, and the sky behind them.
//
// x points to the right, y up and z ahead. Depth runs from 1 close to the camera to 0 far away, which
// keeps far things from flickering.

struct Lamp {
    // Where it is; w is 1 over its range, squared.
    place: vec4f,
    // Its light; w is 0 for a spot, 1 for a point and 2 for light from far away.
    color: vec4f,
    // Where it shines; w is its first shadow, or -1.
    ahead: vec4f,
    // Two numbers for the edge of a spot, how dark its shadow is, and how wide a pixel of the shadow
    // is one meter away.
    more: vec4f,
}

struct Frame {
    see: mat4x4f,
    // Where the camera is; w is 1 when it has no perspective.
    eye: vec4f,
    // From the middle of the picture to its right and upper edge, one meter ahead. w is its size in pixels.
    right: vec4f,
    up: vec4f,
    // w tells how surfaces show: 0 as they are, 1 without light.
    ahead: vec4f,
    // w is the size of the sun in the sky.
    sky_top: vec4f,
    sky_edge: vec4f,
    sky_ground: vec4f,
    // Light from everywhere, for surfaces that look up, to the side and down. w is how much they mirror.
    from_up: vec4f,
    from_side: vec4f,
    from_down: vec4f,
    // w is 0 for none, 1 for linear, 2 and 3 for the two others.
    fog_color: vec4f,
    fog: vec4f,
    // Towards the sun; w is how dark its shadow is.
    sun: vec4f,
    // w is 1 for shadows with smooth edges.
    sun_color: vec4f,
    // How far each of the four shadow pictures reaches, and how large their pixels are in meters.
    parts: vec4f,
    grain: vec4f,
    sun_see: array<mat4x4f, 4>,
    // The number of lamps, and how many pixels of a retro game make one meter, or 0.
    counts: vec4f,
    lamps: array<Lamp, 32>,
    lamp_see: array<mat4x4f, 12>,
    // For each of 32 sorting layers, the picture in `flat_light` with the light that falls on it, or 0.
    flat_sets: array<vec4f, 8>,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sun_shadow: texture_depth_2d_array;
@group(0) @binding(2) var lamp_shadow: texture_depth_2d_array;
@group(0) @binding(3) var closer: sampler_comparison;
// The light of 2D lights as the camera sees it. The first picture shows where sprite masks are.
@group(0) @binding(4) var flat_light: texture_2d_array<f32>;
@group(0) @binding(5) var flat_smooth: sampler;

struct Surface {
    color: vec4f,
    // w is how much of it is metal.
    glow: vec4f,
    // How often the picture repeats, and where it starts.
    place: vec4f,
    // Smoothness, where holes begin, how deep the bumps are, and 0 for lit, 1 for simple, 2 for unlit.
    // Sprites have a program of their own.
    more: vec4f,
    // 1 for bumps, shadows, holes and see-through.
    has: vec4f,
}

@group(1) @binding(0) var<uniform> surface: Surface;
@group(1) @binding(1) var base_map: texture_2d<f32>;
@group(1) @binding(2) var bump_map: texture_2d<f32>;
@group(1) @binding(3) var repeats: sampler;

struct Corner {
    @location(0) at: vec3f,
    @location(1) normal: vec3f,
    @location(2) uv: vec2f,
    // The three rows of the matrix that puts it into the scene.
    @location(3) x: vec4f,
    @location(4) y: vec4f,
    @location(5) z: vec4f,
    // A color, and 1 when shadows fall on it. For sprites, that is the number of the sorting layer whose
    // light falls on it, from 1, and w is 1 when it shows only inside of masks, or 2 outside.
    @location(6) tint: vec4f,
    @location(7) more: vec4f,
    // The part of the picture that it shows: its left, top, right and lower edge.
    @location(8) cut: vec4f,
}

struct Point {
    @builtin(position) screen: vec4f,
    @location(0) at: vec3f,
    @location(1) normal: vec3f,
    @location(2) uv: vec2f,
    @location(3) tint: vec4f,
    @location(4) more: vec4f,
    @location(5) @interpolate(flat) cut: vec4f,
}

@vertex fn vs(c: Corner) -> Point {
    let p = vec4f(c.at, 1.0);
    var at = vec3f(dot(c.x, p), dot(c.y, p), dot(c.z, p));
    if (frame.counts.y > 0.0 && c.more.x > 0.5) {
        // The lower left corner of a sprite goes to the nearest whole pixel, and the rest with it.
        let low = vec2f(c.x.w - (c.x.x + c.x.y) * 0.5, c.y.w - (c.y.x + c.y.y) * 0.5);
        at += vec3f(round(low * frame.counts.y) / frame.counts.y - low, 0.0);
    }
    // A normal stays square to its surface, however the thing is stretched or mirrored.
    let a = vec3f(c.x.x, c.y.x, c.z.x);
    let b = vec3f(c.x.y, c.y.y, c.z.y);
    let d = vec3f(c.x.z, c.y.z, c.z.z);
    let side = sign(dot(cross(a, b), d));
    let normal = (cross(b, d) * c.normal.x + cross(d, a) * c.normal.y + cross(a, b) * c.normal.z) * side;
    var out: Point;
    out.screen = frame.see * vec4f(at, 1.0);
    out.at = at;
    out.normal = normal;
    out.uv = mix(c.cut.xy, c.cut.zw, c.uv) * surface.place.xy + surface.place.zw;
    out.tint = c.tint;
    out.more = c.more;
    out.cut = c.cut;
    return out;
}

// The color of the sky in a direction. `blur` from 0 to 1 softens it, for rough surfaces that mirror it.
fn sky(dir: vec3f, blur: f32) -> vec3f {
    let up = dir.y;
    let high = 1.0 - exp(-max(up, 0.0) * mix(3.2, 1.6, blur));
    let above = mix(frame.sky_edge.rgb, frame.sky_top.rgb, high);
    let low = 1.0 - exp(min(up, 0.0) * mix(14.0, 3.0, blur));
    let below = mix(frame.sky_edge.rgb * 0.72, frame.sky_ground.rgb, low);
    let soft = mix(0.004, 0.6, blur);
    return mix(below, above, smoothstep(-soft, soft, up));
}

fn fogged(color: vec3f, away: f32) -> vec3f {
    let kind = frame.fog_color.w;
    if (kind < 0.5) { return color; }
    var clear = 1.0;
    if (kind < 1.5) { clear = clamp((frame.fog.z - away) / max(frame.fog.z - frame.fog.y, 0.0001), 0.0, 1.0); }
    else if (kind < 2.5) { clear = exp(-frame.fog.x * away); }
    else { clear = exp(-frame.fog.x * frame.fog.x * away * away); }
    return mix(frame.fog_color.rgb, color, clear);
}

// How much of the sun reaches a place: 1 is all of it.
fn sunlight(at: vec3f, normal: vec3f, away: f32) -> f32 {
    if (frame.sun.w <= 0.0 || away > frame.parts.w) { return 1.0; }
    var part = 3;
    if (away < frame.parts.x) { part = 0; } else if (away < frame.parts.y) { part = 1; } else if (away < frame.parts.z) { part = 2; }
    // A surface that the sun only grazes needs more room to its own shadow.
    let slope = 1.0 - clamp(dot(normal, frame.sun.xyz), 0.0, 1.0);
    let moved = at + normal * frame.grain[part] * (0.6 + 2.2 * slope);
    let p = frame.sun_see[part] * vec4f(moved, 1.0);
    let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
    let step = 1.0 / f32(textureDimensions(sun_shadow).x);
    var lit = 0.0;
    if (frame.sun_color.w < 0.5) { lit = textureSampleCompareLevel(sun_shadow, closer, uv, part, p.z); }
    else {
        for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { lit += textureSampleCompareLevel(sun_shadow, closer, uv + vec2f(f32(x), f32(y)) * step * 1.25, part, p.z); } }
        lit /= 9.0;
    }
    // Shadows fade out where the last picture ends.
    let fade = clamp((away - frame.parts.w * 0.9) / (frame.parts.w * 0.1), 0.0, 1.0);
    return mix(1.0, max(lit, fade), frame.sun.w);
}

// The same for a lamp. A point shines to six sides, each with its own picture.
fn lamplight(lamp: Lamp, at: vec3f, normal: vec3f, to: vec3f, away: f32) -> f32 {
    var layer = i32(lamp.ahead.w);
    if (layer < 0) { return 1.0; }
    if (lamp.color.w > 0.5) {
        let a = abs(to);
        if (a.x >= a.y && a.x >= a.z) { layer += select(0, 1, to.x > 0.0); }
        else if (a.y >= a.z) { layer += select(2, 3, to.y > 0.0); }
        else { layer += select(4, 5, to.z > 0.0); }
    }
    let slope = 1.0 - clamp(dot(normal, to), 0.0, 1.0);
    let moved = at + normal * lamp.more.w * away * (0.8 + 2.5 * slope);
    let p = frame.lamp_see[layer] * vec4f(moved, 1.0);
    if (p.w <= 0.0) { return 1.0; }
    let uv = p.xy / p.w * vec2f(0.5, -0.5) + 0.5;
    let deep = p.z / p.w;
    let step = 1.0 / f32(textureDimensions(lamp_shadow).x);
    var lit = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { lit += textureSampleCompareLevel(lamp_shadow, closer, uv + vec2f(f32(x), f32(y)) * step * 1.2, layer, deep); } }
    return mix(1.0, lit / 9.0, lamp.more.z);
}

struct Look {
    plain: vec3f,
    shine: vec3f,
    rough: f32,
    normal: vec3f,
    to_eye: vec3f,
    simple: bool,
}

// What one light adds: the plain color that it scatters to all sides, and its mirror image.
fn lit(look: Look, to: vec3f, light: vec3f) -> vec3f {
    let face = clamp(dot(look.normal, to), 0.0, 1.0);
    if (face <= 0.0) { return vec3f(0.0); }
    let half = normalize(to + look.to_eye);
    let nh = clamp(dot(look.normal, half), 0.0, 1.0);
    let lh = clamp(dot(to, half), 0.0, 1.0);
    let nv = clamp(dot(look.normal, look.to_eye), 0.0001, 1.0);
    let a = max(look.rough * look.rough, 0.003);
    let a2 = a * a;
    let d = nh * nh * (a2 - 1.0) + 1.0;
    // Small mirrors that point the right way, times how many of them hide each other. Both parts leave
    // out the same factor of pi, so a light of strength 1 makes a white wall white.
    let spread = a2 / (d * d);
    let hidden = 0.5 / mix(2.0 * face * nv, face + nv, a);
    let edge = look.shine + (1.0 - look.shine) * pow(1.0 - lh, 5.0);
    return (look.plain + edge * min(spread * hidden, 400.0)) * light * face;
}

@fragment fn fs(p: Point, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let picture = textureSample(base_map, repeats, p.uv);
    let bump = textureSample(bump_map, repeats, p.uv).xy * 2.0 - 1.0;
    let dx = dpdx(p.at);
    let dy = dpdy(p.at);
    let ux = dpdx(p.uv);
    let uy = dpdy(p.uv);
    let color = picture * surface.color * p.tint;
    if (surface.has.z > 0.5 && color.a < surface.more.y) { discard; }
    let away_from_eye = p.at - frame.eye.xyz;
    let away = length(away_from_eye);
    let deep = dot(away_from_eye, frame.ahead.xyz);
    var alpha = 1.0;
    if (surface.has.w > 0.5) { alpha = color.a; }
    var out = color.rgb;
    if (surface.more.w < 1.5 && frame.ahead.w < 0.5) {
        var normal = normalize(p.normal);
        if (!front) { normal = -normal; }
        if (surface.has.x > 0.5) {
            // The directions in which the picture runs over the surface, from how both change on the screen.
            let over = cross(dy, normal) * ux.x + cross(normal, dx) * uy.x;
            let down = cross(dy, normal) * ux.y + cross(normal, dx) * uy.y;
            let size = inverseSqrt(max(max(dot(over, over), dot(down, down)), 1e-20));
            let b = bump * surface.more.z;
            normal = normalize(over * size * b.x + down * size * b.y + normal * sqrt(max(1.0 - dot(b, b), 0.0001)));
        }
        var look: Look;
        look.simple = surface.more.w > 0.5;
        let metal = select(surface.glow.w, 0.0, look.simple);
        look.plain = color.rgb * (1.0 - metal) * 0.96;
        look.shine = mix(vec3f(0.04), color.rgb, metal);
        look.rough = 1.0 - surface.more.x;
        look.normal = normal;
        look.to_eye = -away_from_eye / max(away, 0.0001);
        if (frame.eye.w > 0.5) { look.to_eye = -frame.ahead.xyz; }
        let shadowed = surface.has.y > 0.5 && p.more.x > 0.5;

        // Light from everywhere, and the sky that the surface mirrors.
        let weight = normal * normal;
        let around = select(frame.from_down.rgb, frame.from_up.rgb, normal.y > 0.0) * weight.y + frame.from_side.rgb * (1.0 - weight.y);
        out = look.plain * around;
        let back = reflect(-look.to_eye, normal);
        let nv = clamp(dot(normal, look.to_eye), 0.0, 1.0);
        let r = look.rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
        let k = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
        let mirrored = look.shine * (-1.04 * k + r.z) + clamp(1.04 * k + r.w, 0.0, 1.0);
        out += mirrored * mix(sky(back, look.rough), around, look.rough * look.rough) * frame.from_up.w;

        if (frame.sun_color.x + frame.sun_color.y + frame.sun_color.z > 0.0) {
            var light = frame.sun_color.rgb;
            if (shadowed) { light *= sunlight(p.at, normal, deep); }
            out += lit(look, frame.sun.xyz, light);
        }
        let many = i32(frame.counts.x);
        for (var i = 0; i < many; i++) {
            let lamp = frame.lamps[i];
            if (lamp.color.w > 1.5) { out += lit(look, -lamp.ahead.xyz, lamp.color.rgb); continue; }
            let way = lamp.place.xyz - p.at;
            let d2 = max(dot(way, way), 0.0001);
            let near = clamp(1.0 - d2 * d2 * lamp.place.w * lamp.place.w, 0.0, 1.0);
            if (near <= 0.0) { continue; }
            let to = way * inverseSqrt(d2);
            var light = near * near / d2;
            if (lamp.color.w < 0.5) { let cone = clamp(dot(-to, lamp.ahead.xyz) * lamp.more.x + lamp.more.y, 0.0, 1.0); light *= cone * cone; }
            if (light <= 0.0) { continue; }
            if (shadowed) { light *= lamplight(lamp, p.at, normal, to, sqrt(d2)); }
            out += lit(look, to, lamp.color.rgb * light);
        }
        out += surface.glow.rgb;
    }
    out = fogged(out, away);
    return vec4f(out * alpha, alpha);
}

// The color of a sprite. Nothing of its neighbors in the same picture gets in, however small it is drawn.
fn cut_out(p: Point) -> vec4f {
    let size = vec2f(textureDimensions(base_map));
    let dx = dpdx(p.uv);
    let dy = dpdy(p.uv);
    let wide = abs(p.cut.zw - p.cut.xy) * size;
    let asked = 0.5 * log2(max(max(dot(dx * size, dx * size), dot(dy * size, dy * size)), 0.000001));
    // Copies of the picture that are so small that the sprite is less than a pixel are of no use.
    let level = clamp(asked, 0.0, max(log2(max(min(wide.x, wide.y), 1.0)), 0.0));
    let less = exp2(level - asked);
    let edge = 0.5 * exp2(ceil(level)) / size;
    let low = min(p.cut.xy, p.cut.zw);
    let high = max(p.cut.xy, p.cut.zw);
    let middle = (low + high) * 0.5;
    let at = clamp(p.uv, min(low + edge, middle), max(high - edge, middle));
    return textureSampleGrad(base_map, repeats, at, dx * less, dy * less);
}

// Pictures that stand in the scene by themselves, in the light of 2D lights when there are any.
@fragment fn fs_sprite(p: Point) -> @location(0) vec4f {
    let color = cut_out(p) * surface.color * p.tint;
    let here = p.screen.xy / vec2f(frame.right.w, frame.up.w);
    var alpha = color.a;
    if (p.more.w > 0.5) {
        let inside = clamp(textureSampleLevel(flat_light, flat_smooth, here, 0, 0.0).r, 0.0, 1.0);
        alpha *= select(1.0 - inside, inside, p.more.w < 1.5);
    }
    var out = color.rgb;
    let layer = i32(p.more.x + 0.5) - 1;
    if (layer >= 0) {
        let lit_by = i32(frame.flat_sets[layer / 4][layer % 4] + 0.5);
        if (lit_by > 0) { out *= textureSampleLevel(flat_light, flat_smooth, here, lit_by, 0.0).rgb; }
    }
    out = fogged(out, length(p.at - frame.eye.xyz));
    return vec4f(out * alpha, alpha);
}

@fragment fn fs_sprite_mask(p: Point) -> @location(0) vec4f {
    if (cut_out(p).a * surface.color.a * p.tint.a < 0.05) { discard; }
    return vec4f(p.more.y, p.more.z, 0.0, 1.0);
}

// Only which things are chosen: red for the chosen ones, green for what is inside them.
@fragment fn fs_mask(p: Point) -> @location(0) vec4f {
    if (surface.has.z > 0.5 && textureSample(base_map, repeats, p.uv).a * surface.color.a < surface.more.y) { discard; }
    return vec4f(p.more.y, p.more.z, 0.0, 1.0);
}

// The edges of a mesh.
@fragment fn fs_wire(p: Point) -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0) * 0.55; }

struct Ray {
    @builtin(position) screen: vec4f,
    @location(0) way: vec3f,
}

// One triangle that covers the picture, as far away as can be.
@vertex fn vs_sky(@builtin(vertex_index) i: u32) -> Ray {
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
    var out: Ray;
    out.screen = vec4f(p, 0.0, 1.0);
    out.way = frame.ahead.xyz + frame.right.xyz * p.x + frame.up.xyz * p.y;
    return out;
}

@fragment fn fs_sky(r: Ray) -> @location(0) vec4f {
    let dir = normalize(r.way);
    var out = sky(dir, 0.0);
    let size = frame.sky_top.w;
    if (size > 0.0 && frame.sun_color.x + frame.sun_color.y + frame.sun_color.z > 0.0 && dir.y > -0.01) {
        let off = length(dir - frame.sun.xyz);
        out += frame.sun_color.rgb * (smoothstep(size * 1.1, size * 0.9, off) * 12.0 + exp(-off / max(size, 0.001) * 0.9) * 0.35);
    }
    return vec4f(fogged(out, 100000.0), 1.0);
}
