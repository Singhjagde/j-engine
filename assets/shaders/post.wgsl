// What happens to the finished picture: bright things glow, and the light is fitted to the screen.

struct Post {
    // Brightness, bloom, where bloom begins, and how dark the corners are.
    a: vec4f,
    // Contrast, saturation, and 0 for no curve, 1 for a neutral one and 2 for one like film.
    b: vec4f,
}

@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var glow: texture_2d<f32>;
@group(0) @binding(3) var smooth_: sampler;

struct Pixel {
    @builtin(position) screen: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> Pixel {
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
    return Pixel(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}

fn bright(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

// Keeps only what is brighter than the limit, with a soft start. One very bright pixel must not flicker,
// so the four places count less the brighter they are.
@fragment fn fs_bright(p: Pixel) -> @location(0) vec4f {
    let step = 1.0 / vec2f(textureDimensions(picture));
    var sum = vec3f(0.0);
    var all = 0.0;
    for (var i = 0; i < 4; i++) {
        let c = min(textureSampleLevel(picture, smooth_, p.uv + (vec2f(f32(i & 1), f32(i >> 1u)) * 2.0 - 1.0) * step, 0.0).rgb, vec3f(200.0));
        let most = max(c.r, max(c.g, c.b));
        let knee = post.a.z * 0.5 + 0.0001;
        let soft = clamp(most - post.a.z + knee, 0.0, 2.0 * knee);
        let kept = max(soft * soft / (4.0 * knee), most - post.a.z) / max(most, 0.0001);
        let weight = 1.0 / (1.0 + bright(c));
        sum += c * kept * weight;
        all += weight;
    }
    return vec4f(sum / all, 1.0);
}

// Half the size, each pixel from thirteen places.
@fragment fn fs_down(p: Pixel) -> @location(0) vec4f {
    let s = 1.0 / vec2f(textureDimensions(picture));
    var sum = textureSampleLevel(picture, smooth_, p.uv, 0.0).rgb * 0.125;
    for (var i = 0; i < 4; i++) {
        let d = vec2f(f32(i & 1), f32(i >> 1u)) * 2.0 - 1.0;
        sum += textureSampleLevel(picture, smooth_, p.uv + d * s, 0.0).rgb * 0.125;
        sum += textureSampleLevel(picture, smooth_, p.uv + d * s * 2.0, 0.0).rgb * 0.03125;
        let e = select(vec2f(d.x, 0.0), vec2f(0.0, d.x), i >= 2);
        sum += textureSampleLevel(picture, smooth_, p.uv + e * s * 2.0, 0.0).rgb * 0.0625;
    }
    return vec4f(sum, 1.0);
}

// Twice the size again, softened. It is added to what is there.
@fragment fn fs_up(p: Pixel) -> @location(0) vec4f {
    let s = 1.0 / vec2f(textureDimensions(picture));
    var sum = vec3f(0.0);
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
        sum += textureSampleLevel(picture, smooth_, p.uv + vec2f(f32(x), f32(y)) * s, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))) / 16.0;
    } }
    return vec4f(sum, 0.0);
}

// The curve that Khronos published for pictures of products: colors stay as they are, and only what is
// too bright is pressed together.
fn neutral(c: vec3f) -> vec3f {
    let least = min(c.r, min(c.g, c.b));
    let off = select(0.04, least - 6.25 * least * least, least < 0.08);
    let x = c - off;
    let peak = max(x.r, max(x.g, x.b));
    let start = 0.76;
    if (peak < start) { return x; }
    let d = 1.0 - start;
    let new_peak = 1.0 - d * d / (peak + d - start);
    let g = 1.0 - 1.0 / (0.15 * (peak - new_peak) + 1.0);
    return mix(x * new_peak / peak, vec3f(new_peak), g);
}

// A simple curve by Krzysztof Narkowicz that comes close to the one of the film academy.
fn film(c: vec3f) -> vec3f { let x = c * 0.8; return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }

fn for_screen(c: vec3f) -> vec3f {
    let x = clamp(c, vec3f(0.0), vec3f(1.0));
    return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

@fragment fn fs(p: Pixel) -> @location(0) vec4f {
    var c = textureSampleLevel(picture, smooth_, p.uv, 0.0).rgb;
    if (post.a.y > 0.0) { c += textureSampleLevel(glow, smooth_, p.uv, 0.0).rgb * post.a.y; }
    c *= post.a.x;
    let corner = (p.uv - 0.5) * 1.35;
    c *= mix(1.0, clamp(1.0 - dot(corner, corner) * 1.1, 0.0, 1.0), post.a.w);
    // Contrast turns around a middle gray, counted in doublings as the eye does.
    if (post.b.x != 1.0) { c = pow(max(c, vec3f(0.0)) / 0.18, vec3f(post.b.x)) * 0.18; }
    c = max(mix(vec3f(bright(c)), c, post.b.y), vec3f(0.0));
    if (post.b.z > 1.5) { c = film(c); } else if (post.b.z > 0.5) { c = neutral(c); }
    // A little noise hides the steps between colors that are almost the same.
    let noise = fract(52.9829189 * fract(dot(p.screen.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
    return vec4f(for_screen(c) + noise / 255.0, 1.0);
}
