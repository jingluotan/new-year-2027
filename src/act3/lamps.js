// Silk lanterns in the air and lotus lamps on the water: dots of light, coloured as silk and petals with a flame inside,
// on a dark body that hides what is behind.
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, PlaneGeometry, Points, Quaternion, ShaderMaterial, TubeGeometry, Vector3, AdditiveBlending, InstancedBufferAttribute } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DOT, FLIGHT, breathe, seeds, spread } from './gather.js'
import { BURSTS, NOISE } from './glsl.js'

const TAU = Math.PI * 2
// ---- small geometry kit: every part carries a kind and a place on itself (u around or along, v up or across)
function surface(nu, nv, kind, at) {
  const position = [], part = [], index = []
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { position.push(...at(i / nu, j / nv)); part.push(i / nu, j / nv, kind) }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; index.push(a, b, b + 1, a, b + 1, a + 1) }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
const lathe = (nu, profile, kind) => surface(nu, profile.length - 1, kind, (u, v) => { const [r, y] = profile[Math.round(v * (profile.length - 1))]; return [r * Math.sin(u * TAU), y, r * Math.cos(u * TAU)] })
function tube(points, radius, kind, long = 24, round = 8) {
  const g = new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p))), long, radius, round)
  const uv = g.attributes.uv, part = new Float32Array(uv.count * 3)
  for (let i = 0; i < uv.count; i++) part.set([uv.getX(i), uv.getY(i), kind], i * 3)
  g.deleteAttribute('uv')
  g.setAttribute('aPart', new BufferAttribute(part, 3))
  return g
}
const ring = (r, y, t, kind) => surface(72, 10, kind, (u, v) => { const a = u * TAU, b = v * TAU, q = r + t * Math.cos(b); return [q * Math.sin(a), y - t * Math.sin(b), q * Math.cos(a)] })

const RIBS = 16, MID = 1.0, HALF = .36
const bulge = s => .5 * Math.sqrt(1 - .80 * Math.abs(s) ** 2.6)
// `rough`: the dark body behind the dots needs far fewer triangles than the shape the dots are strewn on.
export async function lanternGeometry(rough = false) {
  const parts = [
    surface(RIBS * (rough ? 4 : 10), rough ? 14 : 40, 0, (u, v) => {             // silk, drawn in a little between the ribs
      const s = v * 2 - 1, fold = Math.abs(Math.sin(u * Math.PI * RIBS)), r = bulge(s) * (1 - .030 * fold ** 1.4)
      return [r * Math.sin(u * TAU), MID + HALF * s, r * Math.cos(u * TAU)]
    }),
  ]
  for (let i = 0; i < RIBS; i++) {
    await breathe()
    const a = i / RIBS * TAU
    parts.push(tube(Array.from({ length: 13 }, (_, k) => { const s = k / 6 - 1, r = bulge(s) + .002; return [r * Math.sin(a), MID + HALF * s, r * Math.cos(a)] }), .0055, 1, rough ? 12 : 28, rough ? 3 : 6))
  }
  const rim = bulge(1)
  for (const g of [1, -1]) {
    const y = MID + g * HALF, up = g
    const p = [[rim * .99, y - up * .012], [rim * 1.05, y], [rim * 1.05, y + up * .018], [rim * .93, y + up * .026], [rim * .92, y + up * .066], [rim * 1.0, y + up * .074], [rim * 1.0, y + up * .092], [rim * .80, y + up * .098]]
    parts.push(lathe(rough ? 40 : 64, g > 0 ? p : p.reverse(), 2), ...(rough ? [] : [ring(rim * 1.055, y + up * .009, .010, 2), ring(rim * 1.005, y + up * .083, .008, 2)]))
  }
  const top = MID + HALF + .098, low = MID - HALF - .098
  parts.push(tube([[-.13, top - .01, 0], [-.10, top + .07, 0], [0, top + .105, 0], [.10, top + .07, 0], [.13, top - .01, 0]], .008, 2, rough ? 8 : 24, rough ? 4 : 8), ...(rough ? [] : [ring(.022, 1.585, .006, 2)]))
  parts.push(tube([[0, low + .02, 0], [0, low - .05, 0], [0, low - .10, 0]], .006, 2, 6, rough ? 4 : 8))
  parts.push(surface(rough ? 10 : 20, rough ? 6 : 12, 2, (u, v) => [.036 * Math.sin(v * Math.PI) * Math.sin(u * TAU), low - .125 - .032 * Math.cos(v * Math.PI), .036 * Math.sin(v * Math.PI) * Math.cos(u * TAU)]))
  parts.push(lathe(20, [[.022, low - .205], [.030, low - .20], [.030, low - .165], [.016, low - .155]], 2))
  for (let i = 0; i < 46; i++) {                       // tassel: silk threads
    if (!(i & 3)) await breathe()
    const a = i * 2.39996, w = Math.sqrt((i + .5) / 46)
    parts.push(tube([[.024 * w * Math.sin(a), low - .20, .024 * w * Math.cos(a)], [.040 * w * Math.sin(a), (low - .2) * .5, .040 * w * Math.cos(a)], [.050 * w * Math.sin(a + .2), .012 * (i % 3), .050 * w * Math.cos(a + .2)]], .0034, 3, rough ? 3 : 8, rough ? 3 : 4))
  }
  return mergeGeometries(parts)
}

function petal(turn, start, length, width, rise, lean, layer, rough) {
  const d = [Math.sin(turn), Math.cos(turn)], e = [d[1], -d[0]]
  return surface(rough ? 9 : 18, rough ? 6 : 12, 4 + layer, (t, v) => {
    const u = v * 2 - 1, half = t > .999 ? .0015 : width * Math.sin(Math.PI * Math.min(1, .10 + .90 * t) ** .80) ** .72
    const r = start + length * t ** (1.05 - .25 * lean), y = .03 + rise * t ** (1 + .9 * lean) + .012 * t ** 8
    const cup = u * u * half * .62, side = u * half, x = r - cup * (1 - lean) * .75
    return [x * d[0] + side * e[0], y + cup * .72, x * d[1] + side * e[1]]
  })
}
export async function lotusGeometry(rough = false) {
  const parts = []
  for (let i = 0; i < 10; i++) { await breathe(); parts.push(petal(i / 10 * TAU, .10, .400, .128, .135, .80, 0, rough)) }
  for (let i = 0; i < 9; i++) { await breathe(); parts.push(petal((i + .5) / 9 * TAU, .085, .325, .120, .235, .55, 1, rough)) }
  for (let i = 0; i < 7; i++) { await breathe(); parts.push(petal((i + .2) / 7 * TAU, .065, .205, .098, .285, .34, 2, rough)) }
  parts.push(lathe(rough ? 20 : 40, [[.050, .02], [.072, .10], [.078, .125], [.070, .132], [.052, .124], [.001, .122]], 2))        // gilded cup
  parts.push(surface(rough ? 24 : 48, rough ? 2 : 6, 7, (u, v) => { const r = .02 + .33 * v; return [r * Math.sin(u * TAU), .010 + .012 * v * Math.sin(u * TAU * 5), r * Math.cos(u * TAU)] }))   // leaf
  // The flame itself: a small drop of bright dots.
  if (!rough) parts.push(surface(14, 14, 8, (u, v) => { const r = .030 * Math.max(0, Math.sin(Math.PI * Math.pow(v, .62))) ** .85; return [r * Math.sin(u * TAU), .165 + .165 * v, r * Math.cos(u * TAU)] }))
  return mergeGeometries(parts)
}

// The colour of silk, petals and metal, lit from inside. Used for the dots and, very dark, for the body behind them.
const SHADE = `
  uniform float uTime, uLit, uMirrored;
  ${NOISE}${BURSTS}
#ifdef PLAIN
  // On the dark body the unevenness of the silk and the light of the fireworks are far below what can be seen.
  #define UNEVEN(p) .47
  #define SKY(p, n, v, gloss, shine) (shine = vec3(0.))
#else
  #define UNEVEN(p) fbm(p)
  #define SKY(p, n, v, gloss, shine) bursts(p, n, v, gloss, shine)
#endif
  float flicker(float seed) { return .92 + .08 * noise2(vec2(uTime * 2.3 + seed * 91., seed * 7.)) + .05 * sin(uTime * .9 + seed * 40.); }
  float burning(float seed, float when) { return uLit * flicker(seed) * (.05 + .95 * smoothstep(-.05, .45, uTime - when)) * (1. + .7 * exp(-max(uTime - when, 0.) * 3.)); }
`
const LANTERN = `${SHADE}
  vec3 shade(vec3 at, vec3 local, vec3 n, vec3 v, vec3 part, float seed, float when) {
    vec3 flame = vec3(0., ${(MID - .10).toFixed(2)}, 0.), toFlame = flame - local, c, shine;
    if (dot(n, v) < 0.) n = -n;
    int kind = int(part.z + .5); float d = length(toFlame), light = burning(seed, when), reach = .115 / (d * d + .04);
    vec3 sky = SKY(at, n, v, 30., shine);
    if (kind == 0) {
      // The flame seen through silk: how close the line of sight passes by it.
      float pass = length(cross(v, toFlame)), core = exp(-pass * pass / .030), wide = exp(-pass * pass / .16), face = max(0., dot(n, v)), across = part.x * ${RIBS}.;
      vec3 silk = mix(vec3(.46, .006, .003), vec3(.92, .060, .006), smoothstep(.12, .75, reach));
      c = silk * (.24 + .72 * reach) + vec3(.86, .20, .012) * wide * .55 + vec3(1., .62, .085) * (core * 1.45 + wide * .42);
      c *= mix(.42, 1., pow(max(face, 0.), .75)) * (.85 + .3 * UNEVEN(vec2(across * 1.4, part.y * 9.) + seed * 30.));
      // Gold thread: two fine borders near each end.
      float s = abs(part.y * 2. - 1.), line = smoothstep(.030, .004, abs(s - .82));
      c = mix(c, vec3(1., .54, .16) * (.35 + 1.1 * reach), line * .85);
      c *= light; c += vec3(.5, .10, .05) * sky * .15 + shine * .10;
    } else if (kind == 1) c = vec3(1., .56, .17) * (.42 + 1.05 * reach) * light + shine * .4;
    else if (kind == 2) {
      float near = exp(-abs(abs(local.y - ${MID.toFixed(1)}) - ${HALF.toFixed(2)}) * 7.);
      c = vec3(1., .60, .21) * (.16 + .34 * near + .30 * pow(max(0., n.x * .5 + .5), 3.)) * light + vec3(1., .72, .36) * (sky * .3 + shine);
    } else c = mix(vec3(1., .13, .03), vec3(.55, .020, .010), smoothstep(0., .9, part.x)) * (.55 + .45 * abs(n.x)) * (.62 - .25 * part.x) * light + sky * vec3(.2, .02, .01);
    return c * uMirrored;
  }`
const LOTUS = `${SHADE}
  vec3 shade(vec3 at, vec3 local, vec3 n, vec3 v, vec3 part, float seed, float when) {
    vec3 flame = vec3(0., .235, 0.), toFlame = flame - local, c, shine; int kind = int(part.z + .5);
    float d = length(toFlame), light = burning(seed, when), fall = .0285 / (d * d + .013); vec3 l = toFlame / d, sky = SKY(at, (dot(n, v) < 0. ? -n : n), v, 24., shine);
    if (kind >= 4 && kind < 7) {
      float t = part.x, u = part.y * 2. - 1., layer = float(kind - 4), lamp = dot(n, l), eye = dot(n, v);
      bool through = lamp * eye < 0.;                                 // we look at the side the flame does not touch
      vec3 inner = mix(vec3(1., .60, .30), vec3(1., .25, .29), smoothstep(.0, .75, t + .15 * abs(u) - .12 * layer));
      vec3 outer = mix(vec3(1., .40, .22), vec3(1., .19, .25), smoothstep(.0, .8, t - .10 * layer));
      float soft = .36 + .64 * abs(lamp), veins = .5 + .5 * sin(u * 30.);
      c = through ? outer * fall * soft * 1.15 * (.76 + .34 * veins) : inner * fall * soft * (.84 + .22 * veins);
      // Thin at the edge and at the tip: there the light comes through.
      float edge = smoothstep(.70, 1., abs(u)) + smoothstep(.86, 1., t);
      c += vec3(1., .62, .56) * (fall * .8 + .16) * edge * .9;
      c += outer * .10 + vec3(1., .52, .18) * .75 * exp(-d * d / .020);
      c *= mix(.42, 1., smoothstep(.02, .17, local.y + .10 * t));     // petals shade each other low in the flower
      c *= light; c += (sky * .16 + shine * .12) * vec3(1., .5, .5);
    } else if (kind == 2) c = vec3(1., .62, .22) * (.25 + 2.2 * fall * max(.15, dot(n, l))) * .45 * light + shine * .3;
    else if (kind == 8) c = mix(vec3(1., .80, .42), vec3(1., .50, .14), smoothstep(.20, .32, local.y)) * 2.6 * light;
    else c = vec3(.014, .070, .045) * (.35 + 3. * fall) * light * (.7 + .3 * sin(part.x * 90.)) + sky * .02;
    return c * uMirrored;
  }`
const bodyVertex = `
  in vec3 aPart; in float aSeed, aWhen; out vec3 vAt, vLocal, vN, vEye, vPart; flat out float vSeed, vWhen;
  void main() {
    vWhen = aWhen; mat4 way = modelMatrix * instanceMatrix; vec4 w = way * vec4(position, 1.); mat3 m = mat3(way);
    vAt = w.xyz; vLocal = position; vN = normal; vPart = aPart; vSeed = aSeed;
    vEye = transpose(m) * (cameraPosition - w.xyz) / dot(m[0], m[0]) + position;    // the eye in the lamp's own space
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const bodyFragment = (shade, trace) => `
  in vec3 vAt, vLocal, vN, vEye, vPart; flat in float vSeed, vWhen; out vec4 outColor;
#define PLAIN
${shade}
  void main() {
    float done = (uTime - vWhen + .10) / .5; if (done < 1. && noise2(vPart.xy * vec2(14., 7.) + vPart.z * 5.) > done) discard;
    outColor = vec4(vec3(.0012, .0010, .0022) + shade(vAt, vLocal, normalize(vN), normalize(vEye - vLocal), vPart, vSeed, vWhen) * ${trace} * smoothstep(.4, 2., done), 1.);
  }`
const dotVertex = (shade, gain, much) => `
  in vec3 aPart; in float aGrain, aSeed; out vec3 vColour; uniform float uWhen, uSeed, uMore, uRes, uFine, uDot; ${shade}${FLIGHT}
  void main() {
    float u = flight(uWhen, 1., aSeed); vec3 local = position, n = normalize(normal);
    if (aPart.z > 7.5) { float h = (local.y - .165) / .165; local.x += (noise2(vec2(uTime * 1.6 + uSeed * 50., 1.)) - .5) * .05 * h * h; }
    vec3 w = (modelMatrix * vec4(local, 1.)).xyz, eye = transpose(mat3(modelMatrix)) * (cameraPosition - w), v = normalize(eye);
    vec4 view = viewMatrix * vec4(climb(w, u, aSeed, .55), 1.);
    float px = projectionMatrix[1][1] * uRes * .5 / -view.z, dot_ = max(1.6, uDot * uRes * uFine / 1440.);
    vec3 c = shade(w, local, n, v, aPart, uSeed, uWhen); float share = min(6., carry(aGrain * uMore * max(abs(dot(n, v)), .16), px, dot_));
    vColour = glow(deep(c * ${gain}, share, ${much}), u, aSeed, uWhen, .10);
    view.z += .02; gl_Position = projectionMatrix * view; gl_PointSize = dot_;
    if (u <= 0.) gl_Position = vec4(2., 2., 2., 1.);
  }`

// The soft glow in the air around each flame.
const flameVertex = `in float aSeed, aWhen; uniform float uTime; out vec2 vP; flat out float vSeed, vOn;
  void main() { vOn = smoothstep(-.05, .30, uTime - aWhen) * (1. + 1.2 * exp(-max(uTime - aWhen, 0.) * 3.)); vP = position.xy * 2.; vSeed = aSeed; vec4 c = viewMatrix * modelMatrix * instanceMatrix * vec4(0., .245, 0., 1.);
    float s = length(vec3(instanceMatrix[0])); c.xy += position.xy * .95 * s; c.z += .10; gl_Position = projectionMatrix * c; }`
const flameFragment = `in vec2 vP; flat in float vSeed, vOn; out vec4 outColor; uniform float uTime, uLit, uMirrored; ${NOISE}
  void main() {
    vec2 p = vP * vec2(.475);                                         // metres
    float r = length(p * vec2(1., .85));
    vec3 c = vec3(1., .46, .13) * (.42 * exp(-r * r / .0060) + .085 * exp(-r * r / .036)) * smoothstep(.475, .30, length(p));
    float f = .92 + .08 * noise2(vec2(uTime * 2.3 + vSeed * 91., vSeed * 7.));
    outColor = vec4(c * uLit * f * vOn * uMirrored, 1.);
  }`

const turn = new Quaternion(), euler = new Euler(), place = new Vector3(), one = new Vector3(1, 1, 1), matrix = new Matrix4()
function flock(geometry, fragmentShader, homes, light, options = {}) {
  const mesh = new InstancedMesh(geometry.clone(), new ShaderMaterial({ glslVersion: '300 es', uniforms: { ...light, uLit: { value: 1 } }, vertexShader: bodyVertex, fragmentShader, side: DoubleSide, ...options }), homes.length)
  mesh.geometry.setAttribute('aSeed', new InstancedBufferAttribute(Float32Array.from(homes, home => home.seed), 1))
  mesh.geometry.setAttribute('aWhen', new InstancedBufferAttribute(Float32Array.from(homes, home => home.when), 1))
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  return mesh
}
// Where a lamp is right now: each in its own slow rhythm.
export function floating(home, time, air) {
  const a = home.seed * 60, k = .7 + .5 * home.seed
  place.set(...home.at)
  if (air) { place.y += .15 * Math.sin(time * .55 * k + a); place.x += .035 * Math.sin(time * .31 * k + a * 1.3) }
  else { place.y += .012 * Math.sin(time * .9 * k + a); place.x += .09 * Math.sin(time * .17 * k + a * 1.9); place.z += .12 * Math.sin(time * .13 * k + a * 2.7) }
  const rad = Math.PI / 180, sway = air ? 2.5 : 2.4
  euler.set(sway * rad * Math.sin(time * .6 * k + a * 1.7), home.turn * rad + .06 * Math.sin(time * .13 * k + a), (home.tilt + sway * Math.sin(time * .7 * k + a * 2.3)) * rad)
  return matrix.compose(place, turn.setFromEuler(euler), one)
}
export async function createLamps(lanterns, lotus, light, dots, share = 1) {
  const all = { ...light, uRes: dots.uRes, uDot: { value: 2.2 } }, clouds = []
  const air = flock(await lanternGeometry(true), bodyFragment(LANTERN, '.30'), lanterns, all), water = flock(await lotusGeometry(true), bodyFragment(LOTUS, '.42'), lotus, all)
  const flames = flock(new PlaneGeometry(1, 1), flameFragment, lotus, light, { vertexShader: flameVertex, blending: AdditiveBlending, transparent: true, depthWrite: false })
  flames.renderOrder = 6
  // Small lanterns are all core: a little less light keeps them golden instead of pale.
  // One set of dots for all lanterns and one for all flowers; the far ones show only the first part of it.
  const DENSE = [1.3, 5, 2.2, .8, 1, 1, 1, .5, 4]
  for (const [shape, homes, afloat, shader, pool, near] of [[await lanternGeometry(), lanterns, true, [LANTERN, '1.6 * (uMirrored > 1. ? vec3(1.) : mix(vec3(.53, .58, .27), vec3(1.), smoothstep(25., 170., px)))', '1.5'], 32000, 13], [await lotusGeometry(), lotus, false, [LOTUS, '2.3', '.25'], 32000, 8.5]]) {
    const { position, normal, aPart } = shape.attributes, count = Math.round(pool * share)
    const edge = i => aPart.getZ(i) >= 4 && aPart.getZ(i) < 7 && (Math.abs(aPart.getY(i) * 2 - 1) > .8 || aPart.getX(i) > .9) ? 1.7 : 1
    const cloud = await spread({ position, normal, index: shape.index, count, weight: (a, b, c) => DENSE[aPart.getZ(a)] * (edge(a) + edge(b) + edge(c)) / 3 })
    const part = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { const q = cloud.corner[i * 3 + k], w = cloud.share[i * 3 + k]; part[i * 3] += w * aPart.getX(q); part[i * 3 + 1] += w * aPart.getY(q); part[i * 3 + 2] = aPart.getZ(q) }
    const data = { position: new BufferAttribute(cloud.position, 3), normal: new BufferAttribute(cloud.normal, 3), aPart: new BufferAttribute(part, 3), aGrain: new BufferAttribute(cloud.grain, 1), aSeed: new BufferAttribute(seeds(count), 1) }
    for (const home of homes) {
      const geometry = new BufferGeometry(), n = Math.min(count, Math.max(Math.round(1400 * share), Math.round(count * (near / (130 - home.at[2])) ** 1.4)))
      for (const name in data) geometry.setAttribute(name, data[name])
      geometry.setDrawRange(0, n)
      const points = new Points(geometry, new ShaderMaterial({ glslVersion: '300 es', uniforms: { ...all, uLit: { value: 1 }, uWhen: { value: home.when }, uSeed: { value: home.seed }, uMore: { value: count / n } }, vertexShader: dotVertex(...shader), fragmentShader: DOT, transparent: true, depthWrite: false, blending: AdditiveBlending }))
      points.matrixAutoUpdate = false; points.frustumCulled = false; points.renderOrder = 5
      points.userData = { home, afloat }
      clouds.push(points)
    }
  }
  const first = Math.min(...[...lanterns, ...lotus].map(home => home.when))
  return {
    objects: [air, water, flames, ...clouds],
    update(time) {
      for (const mesh of [air, water, flames]) mesh.visible = time > first - .15
      for (const points of clouds) {
        const { home, afloat } = points.userData
        points.visible = time > home.when - 1.1
        if (points.visible) { points.matrix.copy(floating(home, time, afloat)); points.matrixWorldNeedsUpdate = true }
      }
      if (!air.visible) return
      lanterns.forEach((home, i) => air.setMatrixAt(i, floating(home, time, true)))
      lotus.forEach((home, i) => { water.setMatrixAt(i, floating(home, time, false)); flames.setMatrixAt(i, matrix) })
      for (const mesh of [air, water, flames]) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
