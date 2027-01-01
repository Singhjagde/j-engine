// Draws every flat thing on screen: boxes with rounded corners, borders, shadows, text, icons,
// pictures and lines. Each instance makes one quad, so most of a window is a single draw call.
// `gui/paint.blood` writes the instances; change both together.

struct Screen {
    // Size of the target in pixels.
    size: vec2f,
    unused: vec2f,
}

struct Quad {
    @builtin(vertex_index) corner: u32,
    // Left, top, width and height in pixels. For a line: where it starts and where it ends.
    @location(0) place: vec4f,
    // Left, top, width and height in the picture, from 0 to 1.
    @location(1) source: vec4f,
    // Nothing is drawn outside: left, top, right, bottom.
    @location(2) clip: vec4f,
    @location(3) fill: vec4f,
    // Color of the border, or the end of a gradient.
    @location(4) border: vec4f,
    // Corner radii: top left, top right, bottom right, bottom left.
    @location(5) radius: vec4f,
    // Border or line width, softness of the edge, and the kind.
    @location(6) look: vec4f,
}

const BOX: f32 = 0.0;
const PICTURE: f32 = 1.0;
const LINE: f32 = 2.0;
const ACROSS: f32 = 3.0;
const DOWN: f32 = 4.0;
const CHECKER: f32 = 5.0;

struct Pixel {
    @builtin(position) at: vec4f,
    // Distance from the middle of the box, in pixels.
    @location(0) from_middle: vec2f,
    @location(1) source: vec2f,
    @location(2) @interpolate(flat) half_size: vec2f,
    @location(3) @interpolate(flat) clip: vec4f,
    @location(4) @interpolate(flat) fill: vec4f,
    @location(5) @interpolate(flat) border: vec4f,
    @location(6) @interpolate(flat) radius: vec4f,
    @location(7) @interpolate(flat) look: vec4f,
    // The part of the picture, as its two corners.
    @location(8) @interpolate(flat) part: vec4f,
}

@group(0) @binding(0) var<uniform> screen: Screen;
@group(1) @binding(0) var picture: texture_2d<f32>;
@group(1) @binding(1) var smooth_sampler: sampler;

@vertex fn vs(q: Quad) -> Pixel {
    let unit = vec2f(f32(q.corner & 1u), f32(q.corner >> 1u));
    // Room for the soft edge, and one pixel for smoothing.
    let room = q.look.y + 1.0;
    var out: Pixel;
    var at: vec2f;
    if q.look.z == LINE {
        let along = q.place.zw - q.place.xy;
        let size = max(length(along), 0.0001);
        let dir = along / size;
        out.half_size = vec2f(size * 0.5 + q.look.x * 0.5, q.look.x * 0.5);
        out.from_middle = (unit * 2.0 - 1.0) * (out.half_size + room);
        at = (q.place.xy + q.place.zw) * 0.5 + dir * out.from_middle.x + vec2f(-dir.y, dir.x) * out.from_middle.y;
        out.source = vec2f(0.0);
        out.radius = vec4f(q.look.x * 0.5);
        out.look = vec4f(0.0, q.look.yzw);
    } else {
        at = q.place.xy - room + unit * (q.place.zw + 2.0 * room);
        out.half_size = q.place.zw * 0.5;
        out.from_middle = at - q.place.xy - out.half_size;
        let along = (at - q.place.xy) / max(q.place.zw, vec2f(0.0001));
        // 2 and 3 are pictures that lie on their side.
        out.source = q.source.xy + select(along, along.yx, q.look.w > 1.5) * q.source.zw;
        out.radius = q.radius;
        out.look = q.look;
    }
    out.at = vec4f(at.x / screen.size.x * 2.0 - 1.0, 1.0 - at.y / screen.size.y * 2.0, 0.0, 1.0);
    out.clip = q.clip;
    out.fill = q.fill;
    out.border = q.border;
    out.part = vec4f(min(q.source.xy, q.source.xy + q.source.zw), max(q.source.xy, q.source.xy + q.source.zw));
    return out;
}

// Distance to the edge of a box with rounded corners; negative inside.
fn box_distance(p: vec2f, half_size: vec2f, radius: vec4f) -> f32 {
    let side = select(radius.xw, radius.yz, p.x > 0.0);
    let r = select(side.x, side.y, p.y > 0.0);
    let q = abs(p) - half_size + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}

fn premultiplied(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a); }

@fragment fn fs(in: Pixel) -> @location(0) vec4f {
    // Colors leave this shader multiplied by their own opacity.
    // A part of a picture shows nothing of what is beside it.
    let half_pixel = 0.5 / vec2f(textureDimensions(picture));
    let inside = clamp(in.source, in.part.xy + half_pixel, max(in.part.zw - half_pixel, in.part.xy + half_pixel));
    let texel = textureSampleLevel(picture, smooth_sampler, select(in.source, inside, in.look.w > 0.5), 0.0);
    if in.at.x < in.clip.x || in.at.y < in.clip.y || in.at.x > in.clip.z || in.at.y > in.clip.w { discard; }
    let kind = in.look.z;
    let d = box_distance(in.from_middle, in.half_size, in.radius);
    let soft = max(in.look.y, 0.5);
    let shape = 1.0 - smoothstep(-soft, soft, d);
    var color = premultiplied(in.fill);
    if kind == PICTURE {
        color = texel * color.a * vec4f(in.fill.rgb, 1.0);
    } else if kind == ACROSS || kind == DOWN {
        let t = (in.from_middle / max(in.half_size, vec2f(0.0001)) + 1.0) * 0.5;
        color = mix(color, premultiplied(in.border), clamp(select(t.y, t.x, kind == ACROSS), 0.0, 1.0));
    } else if kind == CHECKER {
        let cell = floor((in.from_middle + in.half_size) / 6.0);
        color = select(color, premultiplied(in.border), (i32(cell.x) + i32(cell.y)) % 2 != 0);
    } else if in.look.x > 0.0 {
        color = mix(color, premultiplied(in.border), smoothstep(-0.5, 0.5, d + in.look.x));
    }
    return color * shape;
}
