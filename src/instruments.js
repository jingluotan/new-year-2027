// The outline of the year, the rings around the year and memories, and the star chart
// that joins the memories. Each hairline is a ribbon with its light in the middle pixel.
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three'
import { WAKE } from './timeline.js'

const TAU = Math.PI * 2
const HAIR = `
  uniform float uScale, uPixel, uTime, uDim; uniform vec2 uWindow;
  out float vAcross;                         // pixels from the middle of the line
  // One edge of a ribbon through p, on its way to q (both in the world); \`wide\`: pixels from the middle to the edge.
  vec4 hair(vec3 p, vec3 q, float side, float wide) {
    vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.), b = projectionMatrix * viewMatrix * vec4(q, 1.);
    vec2 way = (b.xy / b.w - a.xy / a.w) * uWindow; way = length(way) > 1e-5 ? normalize(way) : vec2(1., 0.);
    vAcross = side * wide;
    a.xy += vec2(-way.y, way.x) * vAcross * 2. / uWindow * a.w;
    return a;
  }
`
const LINE = `in float vAcross; uniform float uPixel; float line(float wide) { float x = vAcross / (wide * uPixel); return exp(-x * x); }`
const MOON = 'vec3(.46, .70, 1.)', GOLD = 'vec3(1., .72, .42)'

// Ribbon pieces: every corner knows its own place and the place the line goes to. `put` returns the numbers of one place.
function ribbons(pieces) {
  const at = [], to = [], side = [], index = [], size = pieces[0].places[0].length
  for (const { places } of pieces) places.forEach((place, i) => {
    const last = i === places.length - 1, next = last ? places[i].map((v, k) => 2 * v - places[i - 1][k]) : places[i + 1], n = side.length
    for (const s of [-1, 1]) { at.push(...place); to.push(...next); side.push(s) }
    if (!last) index.push(n, n + 1, n + 3, n, n + 3, n + 2)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(side.length * 3), 3))
  geometry.setAttribute('aAt', new BufferAttribute(new Float32Array(at), size)); geometry.setAttribute('aTo', new BufferAttribute(new Float32Array(to), size)); geometry.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 1))
  geometry.setIndex(index)
  return geometry
}
function drawn(geometry, uniforms, vertexShader, fragmentShader, order) {
  const mesh = new Mesh(geometry, new ShaderMaterial({ glslVersion: '300 es', uniforms, vertexShader, fragmentShader, transparent: true, side: DoubleSide, depthWrite: false, depthTest: false, blending: AdditiveBlending }))
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}
const circle = (n, more, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => [from + (to - from) * i / n, 1, ...more])

// ---- the year
// Rings: [half width, half height, roll, turns per second, light]. The click sends them out of the figures.
const RINGS = [[3.14, 1.37, -.06, .012, .60], [2.94, 1.40, .10, -.018, .40], [3.30, 1.17, .03, .026, .26]]
function figures(shared, contour) {
  const pieces = []
  RINGS.forEach((_, ring) => pieces.push(...(ring === 1 ? Array.from({ length: 9 }, (_, i) => ({ places: circle(28, [ring, 0], i / 9, i / 9 + .085) })) : [{ places: circle(220, [ring, 0]) }])))
  for (let i = 0; i < 180; i++) { const long = i % 15 ? i % 5 ? .012 : .022 : .046; pieces.push({ places: [[i / 180, 1 - long, 0, 1], [i / 180, 1, 0, 1]] }) }
  for (let i = 0; i < 48; i++) pieces.push({ places: [[i / 48, 1, 2, 1], [i / 48, 1.014, 2, 1]] })
  const uniforms = { ...shared }
  const rings = drawn(ribbons(pieces), uniforms, `
    in vec4 aAt, aTo; in float aSide; uniform vec3 uCentre; uniform float uYear, uSince, uCalm; uniform vec2 uLean;
    out float vLight; out float vGold; ${HAIR}
    const vec4 RING[3] = vec4[3](${RINGS.map(r => `vec4(${r.slice(0, 4).map(v => v.toFixed(3)).join(', ')})`).join(', ')});
    const float LIGHT[3] = float[3](${RINGS.map(r => r[4].toFixed(2)).join(', ')});
    vec3 place(vec4 a) {
      int i = int(a.z + .5); vec4 ring = RING[i]; float open = smoothstep(0., 1.1, uSince), turn = (a.x + ring.w * uTime * uCalm) * ${TAU.toFixed(5)};
      // They widen, each at its own pace.
      vec2 r = ring.xy * a.y * (.62 + .38 * smoothstep(-.15, .45, uSince) + open * open * (.55 + .30 * a.z)), p = vec2(cos(turn), sin(turn)) * r;
      float roll = ring.z + uLean.x * (.10 + .05 * a.z) + open * (i == 1 ? -.5 : .4), c = cos(roll), s = sin(roll);
      float deep = sin(turn) * sqrt(max(ring.x * ring.x - ring.y * ring.y, 0.)) * (1. + uLean.y * .3);
      p.y *= 1. + uLean.y * .22 * (i == 1 ? -1. : 1.);
      return uCentre + vec3(c * p.x - s * p.y, s * p.x + c * p.y, -deep * .20) * uYear;
    }
    void main() {
      vec3 p = place(aAt); int i = int(aAt.z + .5);
      gl_Position = hair(p, place(aTo), aSide, 2.6 * uPixel);
      // A soft light runs along every ring and pulls a tail behind it.
      float tail = fract(-(aAt.x - uTime * uCalm * (i == 1 ? -.050 : .038 + .02 * aAt.z))), run = exp(-tail * 9.) * smoothstep(0., .004, tail);
      float gone = smoothstep(.0, .35, uSince) * exp(-uSince * 2.1) * smoothstep(1.5, .7, uSince);
      vGold = run * .55;
      vLight = LIGHT[i] * (aAt.w > .5 ? .62 : .52 + 1.5 * run) * gone * uDim;
    }`, `in float vLight, vGold; out vec4 color; ${LINE} void main() { color = vec4(mix(${MOON}, ${GOLD}, vGold) * vLight * line(.72), 1.); }`, 2)

  // The outline of the figures, with data points that run along the strokes.
  const lines = drawn(ribbons(contour), uniforms, `
    in vec4 aAt, aTo; in float aSide; uniform vec3 uCentre; uniform float uYear, uSince, uStood, uCalm; out vec2 vWay; out float vLight, vPx, vX; ${HAIR}
    void main() {
      vec3 p = uCentre + vec3(aAt.xy, 0.) * uYear, q = uCentre + vec3(aTo.xy, 0.) * uYear;
      gl_Position = hair(p, q, aSide, 5. * uPixel);
      vPx = uScale * uYear / gl_Position.w; vWay = aAt.zw; vX = aAt.x;
      // Drawn from the middle outwards as the last particles arrive.
      float drawn = uStood + .8 - abs(aAt.x) / 2.6 * .5;
      vLight = smoothstep(0., .5, drawn) * (uSince < 0. ? 1. : exp(-uSince * 7.));
    }`, `in vec2 vWay; in float vLight, vPx, vX; uniform float uTime, uCalm; out vec4 color; ${LINE}
    void main() {
      // vWay: metres along the loop, and its whole length. Two to five points on every loop.
      float count = max(1., floor(vWay.y / 1.9)), gap = vWay.y / count, s = mod(vWay.x - uTime * .42 * uCalm, gap), off = (s - gap * .5) * vPx / uPixel, x = vAcross / uPixel;
      float point = exp(-(off * off + x * x) / 5.) * 6. + exp(-x * x * 1.4) * exp(min(off, 0.) * .045) * step(off, 0.) * 1.3;
      vec3 c = mix(${MOON}, ${GOLD}, smoothstep(-1.4, 2.4, vX));
      color = vec4((c * .20 * line(.75) + mix(c, vec3(1.), .5) * point) * vLight, 1.);
    }`, 4)

  return [rings, lines]
}

// ---- the instrument around every memory
function gauges(shared, lights, count) {
  const pieces = []
  for (let i = 0; i < count; i++) {
    pieces.push({ places: circle(64, [i, 0]) }, { places: circle(48, [i, 1]) })
    for (let k = 0; k < 24; k++) pieces.push({ places: [[k / 24, k % 6 ? .945 : .89, i, 2], [k / 24, 1, i, 2]] })
    for (let k = 0; k < 4; k++) pieces.push({ places: [[k / 4 + .125, 1.0, i, 3], [k / 4 + .125, 1.13, i, 3]] })
  }
  const N = count
  return drawn(ribbons(pieces), { ...shared, uHome: lights.uHome, uAge: lights.uAge, uHover: lights.uHover, uBlank: lights.uBlank }, `
    #define N ${N}
    in vec4 aAt, aTo; in float aSide; uniform vec3 uHome[N]; uniform float uAge[N], uHover[N], uBlank[N], uGone, uCalm;
    out float vLight, vTurn, vPx, vKind, vDot, vDrawn, vWarm; ${HAIR}
    vec3 place(vec4 a, vec3 home, float blank, float lock, float seed) {
      int kind = int(a.w + .5);
      float R = blank > .5 ? .088 : kind == 1 ? .175 : .268, spin = uTime * uCalm * (kind == 1 ? -.05 : .035) + seed;
      R *= 1. - (kind == 1 ? .48 : .44) * lock * (1. - blank);
      // At rest the rings lie at a slant, each at its own; pointed at, the outer one turns to face us and holds.
      float lean = (kind == 1 ? 1.28 : 1.20) + .10 * sin(uTime * uCalm * .4 + seed * 9.), roll = (seed - .5) * .9 + (kind == 1 ? 1.2 : 0.);
      lean *= 1. - lock; roll *= 1. - lock;
      if (kind != 1) { spin = mix(spin, floor(spin * 4. + .5) / 4., lock); }
      float turn = (a.x + spin) * ${TAU.toFixed(5)}; vec2 p = vec2(cos(turn), sin(turn) * cos(lean)) * R * a.y;
      float c = cos(roll), s = sin(roll);
      return home + vec3(c * p.x - s * p.y, s * p.x + c * p.y, sin(turn) * sin(lean) * R * a.y);
    }
    void main() {
      int i = int(aAt.z + .5), kind = int(aAt.w + .5); float age = uAge[i], blank = min(1., uBlank[i]), lock = uHover[i], seed = fract(float(i) * .618 + .13);
      vec3 p = place(aAt, uHome[i], blank, lock, seed), q = place(aTo, uHome[i], blank, lock, seed);
      gl_Position = hair(p, q, aSide, (kind == 2 || kind == 3 ? 2.4 : 5.) * uPixel);
      float away = gl_Position.w; vPx = uScale / away * (blank > .5 ? .088 : .268);
      float opening = age - ${WAKE} - .16 * float(kind == 1);
      vTurn = aAt.x; vKind = aAt.w; vDrawn = smoothstep(0., .74, opening);
      vDot = fract(uTime * uCalm * (kind == 1 ? -.13 : .09) * (.8 + .4 * seed) + seed);
      vWarm = 1. - blank;
      float size = smoothstep(9., 26., vPx / uPixel);      // too small for ticks: only the ring
      vLight = smoothstep(0., .4, opening) * uDim * (1. - uGone) * mix(1.1, .60, smoothstep(8., 36., away));
      vLight *= mix(.62, .34, blank) * (1. + .9 * lock) * (kind == 1 ? .62 * (1. - blank) : 1.);
      if (kind == 2) vLight *= size * (1. - blank) * (.55 + .45 * lock);
      if (kind == 3) vLight *= lock * (1. - blank);
      if (uBlank[i] > 1.5) vLight = 0.;
    }`, `in float vLight, vTurn, vPx, vKind, vDot, vDrawn, vWarm; out vec4 color; ${LINE}
    void main() {
      vec3 cool = ${MOON}, c = mix(cool, ${GOLD}, .72 * vWarm);
      float drawn = vKind > 1.5 ? smoothstep(.0, .05, vDrawn * 1.05 - vTurn) : smoothstep(0., .01, vDrawn * 1.01 - vTurn), light = line(.72);
      if (vKind < 1.5) {
        float off = abs(fract(vTurn - vDot + .5) - .5) * 6.2832 * vPx / uPixel, x = vAcross / uPixel;
        float joined = smoothstep(.72, 1., vDrawn);
        light *= 1. + exp(-abs(vDrawn - vTurn) * 40.) * (1. - joined);
        light += 2.6 * exp(-(off * off + x * x) / 3.2) * joined;
      }
      color = vec4(mix(c, vec3(1.), .15) * light * vLight * drawn, 1.);
    }`, 4)
}

// ---- the star chart
function chart(shared, lights, links) {
  const each = 73, geometry = ribbons(Array.from({ length: links }, (_, k) => ({ places: Array.from({ length: each }, (_, i) => [0, 0, 0, 0, i / (each - 1), k]) })))
  // Six numbers do not fit one attribute: place and light, then the way along the line and its number.
  const n = geometry.attributes.aSide.count, at = new Float32Array(n * 4), to = new Float32Array(n * 3), way = new Float32Array(n * 2), all = geometry.attributes.aAt.array
  for (let i = 0; i < n; i++) way.set([all[i * 6 + 4], all[i * 6 + 5]], i * 2)
  geometry.setAttribute('aAt', new BufferAttribute(at, 4)); geometry.setAttribute('aTo', new BufferAttribute(to, 3)); geometry.setAttribute('aWay', new BufferAttribute(way, 2))
  const uniforms = { ...shared, uDrawn: { value: Array.from({ length: Math.max(1, links) }, () => 0) } }
  const mesh = drawn(geometry, uniforms, `
    in vec4 aAt; in vec3 aTo; in vec2 aWay; in float aSide; uniform float uDrawn[${Math.max(1, links)}], uGone; out float vLight, vAlong, vShow; ${HAIR}
    void main() { gl_Position = hair(aAt.xyz, aTo, aSide, 4. * uPixel); vAlong = aWay.x; vShow = uDrawn[int(aWay.y + .5)]; vLight = aAt.w * uDim * (1. - uGone); }`, `
    in float vLight, vAlong, vShow; uniform float uTime, uCalm; out vec4 color; ${LINE}
    void main() {
      float drawn = smoothstep(0., .02, vShow * 1.02 - vAlong), tip = exp(-abs(vShow - vAlong) * 60.) * step(vShow, .999);
      float run = fract(vAlong * .5 - uTime * uCalm * .045), spark = exp(-run * 60.) * smoothstep(0., .003, run);
      color = vec4(${MOON} * line(.52) * vLight * drawn * (.17 + .9 * tip + .5 * spark), 1.);
    }`, 3)
  return {
    mesh, uniforms,
    pairs: [],
    // `arcs`: { from, to, line }, the numbers of two lights and the places between them. Arcs that are not needed stay dark.
    set(arcs) {
      this.pairs = arcs
      at.fill(0)
      arcs.forEach(({ line }, k) => {
        const spot = s => { const w = s * (line.length - 1), i = Math.min(line.length - 2, Math.floor(w)); return line[i].clone().lerp(line[i + 1], w - i) }
        for (let i = 0; i < each; i++) {
          const s = i / (each - 1), here = spot(s), next = i < each - 1 ? spot((i + 1) / (each - 1)) : here.clone().multiplyScalar(2).sub(spot(1 - 1 / (each - 1)))
          for (const side of [0, 1]) { const n = (k * each + i) * 2 + side; at.set([...here, 1], n * 4); to.set([...next], n * 3) }
        }
      })
      geometry.attributes.aAt.needsUpdate = geometry.attributes.aTo.needsUpdate = true
    },
  }
}

// `contour`: loops of the year, each { points, long } in metres. `lights`: the uniforms of lights.js. `events`: how many memories the chart joins.
export function createInstruments({ lens, hero, contour, lights, count, events, reduced }) {
  const shared = { ...lens, uWindow: { value: { x: 1, y: 1 } }, uCentre: hero.uCentre, uYear: hero.uYear, uSince: hero.uSince, uStood: hero.uStood, uLean: { value: { x: 0, y: 0 } }, uCalm: { value: reduced ? .25 : 1 }, uGone: { value: 0 } }
  const loops = contour.map(({ points, long }) => ({ places: [...points, points[0]].map(([x, y], i) => [x, y, i / points.length * long, long]) }))
  const opening = figures(shared, loops), rings = gauges(shared, lights, count), lines = events > 1 ? chart(shared, lights, events - 1) : null
  let early = 6
  return {
    objects: [...opening, rings, ...(lines ? [lines.mesh] : [])], uniforms: shared, chart: lines,
    resize(width, height) { Object.assign(shared.uWindow.value, { x: width, y: height }) },
    // `ages`: seconds since each memory began to glow, in order of appearance.
    update(dt, since, ages, leaving) {
      const before = since < 1.6
      opening[0].visible = before && (since >= 0 || early > 0); opening[1].visible = before
      // The first pictures draw them while they are still dark, so that the graphics card has them ready at the click.
      rings.visible = (since > 0 || early-- > 0) && shared.uGone.value < 1
      if (leaving) shared.uGone.value = Math.min(1, shared.uGone.value + dt * 4.5)
      if (!lines) return
      lines.mesh.visible = rings.visible
      lines.uniforms.uDrawn.value = lines.uniforms.uDrawn.value.map((_, k) => Math.min(1, Math.max(0, (Math.min(ages[lines.pairs[k]?.from] ?? -9, ages[lines.pairs[k]?.to] ?? -9) - 1.5) / (reduced ? .01 : 1.1))))
    },
  }
}
