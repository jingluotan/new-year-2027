// Everything in act 3 is made of dots that gather in a golden cloud, find their place and stay there, alive.
import { randomSource } from '../random.js'

// Work in small bites, so that loading during acts 1 and 2 never holds up a frame.
let since = 0
export const pace = { limit: 4 }            // milliseconds of work per frame
export const breathe = async () => { if (performance.now() - since < pace.limit) return; await new Promise(next => { const go = () => { if (!next) return; since = performance.now(); next(); next = null }; requestAnimationFrame(go); setTimeout(go, 60) }) }

// Even dots on triangles. `weight(a, b, c)`: how densely a triangle (three corners) is covered.
// Point n sits at (n + 1/2) / count of the covered area, placed in its triangle by the R2 sequence: no clumps, no holes.
// Gives place, direction, the surface every dot stands for (`grain`, square metres) and its nearest corner.
// The order is mixed, so that drawing only the first ones thins everything evenly.
export async function spread({ position, index, count, weight, normal }) {
  const triangles = index.count / 3, ladder = new Float64Array(triangles), dense = new Float32Array(triangles), p = position.array, step = position.isInterleavedBufferAttribute ? 0 : position.itemSize
  const get = step && !position.normalized ? (i, k) => p[i * step + k] : (i, k) => position.getComponent(i, k), face = new Float32Array(triangles * 3)
  let total = 0
  for (let t = 0; t < triangles; t++) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2), x = get(a, 0), y = get(a, 1), z = get(a, 2)
    const ux = get(b, 0) - x, uy = get(b, 1) - y, uz = get(b, 2) - z, vx = get(c, 0) - x, vy = get(c, 1) - y, vz = get(c, 2) - z
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, long = Math.hypot(nx, ny, nz) || 1e-12
    face[t * 3] = nx / long; face[t * 3 + 1] = ny / long; face[t * 3 + 2] = nz / long
    dense[t] = weight(a, b, c, face[t * 3], face[t * 3 + 1], face[t * 3 + 2])
    ladder[t] = total += long / 2 * dense[t]
    if (!(t & 1023)) await breathe()
  }
  const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), grain: new Float32Array(count), corner: new Uint32Array(count * 3), share: new Float32Array(count * 3) }
  const random = randomSource(5)
  for (let n = 0, t = 0; n < count; n++) {
    const want = (n + .5) / count * total, at = n * 48271 % count
    while (t < triangles - 1 && ladder[t] < want) t++
    // A little loose, or large faces would show rows and curves.
    const loose = Math.min(.5, .9 / Math.sqrt(count * (ladder[t] - (t ? ladder[t - 1] : 0)) / total + 1))
    const s = Math.sqrt((n * .7548776662466927 + loose * random()) % 1), r = (n * .5698402909980532 + loose * random()) % 1, w = [1 - s, s * (1 - r), s * r]
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t * 3 + k)
      out.corner[at * 3 + k] = i; out.share[at * 3 + k] = w[k]
      for (let j = 0; j < 3; j++) { out.position[at * 3 + j] += w[k] * get(i, j); out.normal[at * 3 + j] += normal ? w[k] * normal.getComponent(i, j) : face[t * 3 + j] / 3 }
    }
    out.grain[at] = total / count / dense[t]
    if (!(n & 511)) await breathe()
  }
  return out
}
export function seeds(count, start = 606) { const random = randomSource(start), out = new Float32Array(count); for (let i = 0; i < count; i++) out[i] = random(); return out }

// The way of one dot, for vertex shaders. `r`: its own random number, `when`: the second at which it is in its place.
export const FLIGHT = `
  float own(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  // 0 waiting, 1 in its place
  float flight(float when, float rise, float r) { return clamp((uTime - when + rise * (.62 + .38 * own(r * 91.7))) / (rise * (.52 + .30 * own(r * 37.3))), 0., 1.); }
  float still(float u) { return 1. - pow(max(1. - u, 0.), 2.6); }
  // From the ground, in a loose spiral, up to the place it draws.
  vec3 climb(vec3 p, float u, float r, float size) {
    float open = 1. - still(u), k = own(r * 91.7), q = own(r * 37.3), turn = r * 6.2832 + open * (2.2 + k * 2.);
    p.y = mix(p.y * (.10 + .35 * q), p.y, 1. - open);
    return p + vec3(cos(turn), .55 * sin(turn * 1.3), sin(turn)) * open * size * (1.2 + 5. * k);
  }
  // Gold on the way, its own colour at the end, with one flash as it arrives; then it only shimmers a little.
  vec3 glow(vec3 colour, float u, float r, float when, float flying) {
    float k = own(r * 53.9), after = uTime - when;
    float shimmer = 1. + .16 * sin(uTime * (.7 + 1.9 * k) + r * 900.) + 1.1 * pow(max(0., sin(uTime * (.25 + .4 * k) + r * 1700.)), 60.);
    colour *= (.66 + .68 * k) * shimmer * (1. + .55 * exp(-max(after, 0.) * 4.));
    return mix(vec3(1., .58, .20) * flying * (.4 + k), colour, smoothstep(.72, 1., u)) * smoothstep(0., .12, u);
  }
  // Red light bleaches to pink where dots pile up: the redder, the earlier it stops growing.
  vec3 deep(vec3 c, float share, float much) { c *= max(share, 1.); float top = max(c.r, max(c.g, c.b)); return c * min(share, 1.) / (1. + much * top * smoothstep(.45, .95, 1. - c.g / max(c.r, 1e-4))); }
  // Share of the light one dot has to carry: the surface it stands for, over the surface it covers on the screen. Same picture at every size.
  float carry(float metres, float px, float dot_) { return metres * px * px / (.28 * dot_ * dot_); }
`
export const DOT = 'in vec3 vColour; out vec4 outColor; void main() { float r = length(gl_PointCoord - .5) * 2.; outColor = vec4(vColour * exp(-r * r * 2.6) * smoothstep(1., .7, r), 1.); }'
