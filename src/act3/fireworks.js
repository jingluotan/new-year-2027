// Fireworks. Every spark follows one formula (drag and gravity), so the whole trail can be drawn at any moment without a simulation.
// Each trail is a row of single sparks: the head throws them off, they hang in the air, flicker and sink. A faint ribbon holds them together.
import { AdditiveBlending, BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Points, ShaderMaterial, Vector4 } from 'three'
import { randomSource } from '../random.js'
import { NOISE } from './glsl.js'

const linear = hex => [16, 8, 0].map(k => { const c = (hex >> k & 255) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4 })
export const GOLD = linear(0xffbe52), PALE = linear(0xfff0cc), AMBER = linear(0xff7a1c), RED = linear(0xff3a1c), ROSE = linear(0xff6f8c), JADE = linear(0x55dc9e), VIOLET = linear(0xa878ff)
const LIMIT = 6000, SEGMENTS = 40, GLITTER = 22, THROWN = 96, EMBER = .9, LATER = 1.18      // EMBER: the drag by which the shaders know an ember; it glows a little longer than it falls

const FLIGHT = `
  in vec4 aFrom, aSpeed, aWay, aBody, aTail;       // xyz + birth, xyz + seconds of trail, drag gravity life seed, colour + light, colour + width
  uniform float uTime, uRes, uFine; flat out float vFree;
  ${NOISE}
  float age() { return uTime - aFrom.w; }
  float rising() { return step(aWay.x, .7); }      // only a shell on its way up has so little drag
  vec3 along(float t) {
    float k = aWay.x, e = (1. - exp(-k * t)) / k;
    vec3 p = aFrom.xyz + aSpeed.xyz * e; p.y -= aWay.y / k * (t - e);
    // An ember sways like a leaf, and stands still where it lands.
    if (abs(k - ${EMBER}) < .001) { float u = clamp(t * ${LATER} / aWay.z, 0., 1.), w = sin(3.1416 * u); p.x += w * 1.5 * sin(t * (2.1 + 1.3 * aWay.w) + aWay.w * 40.); p.y += w * .35 * cos(t * (4.2 + 2.6 * aWay.w) + aWay.w * 80.); }
    return p;
  }
  // What was left behind hangs in the air, drifts a little and sinks.
  vec3 trail(float u, out float since) {
    float a = age(), t = max(a - aSpeed.w * (1. - u), 0.); since = a - t;
    vec3 p = along(t); float s = since * since / (1. + since);
    p.y -= .55 * s; p.x += (.30 + .25 * sin(t * 5. + aWay.w * 50.)) * .30 * s; p.z += .2 * sin(t * 4. + aWay.w * 90.) * s;
    p.x += rising() * (.46 * sin(t * 6. + aWay.w * 60.) + .22 * sin(t * 15. + aWay.w * 31.)) * min(since * 2.2, 1.);      // smoke is not straight
    return p;
  }
  float power(float u, float since) {
    float a = age(), life = aWay.z;
    // The tail of a shell grows short and dies as it slows down; the last to go out is its tip.
    if (rising() > .5) return smoothstep(0., .25, a) * (1. - smoothstep(life * mix(.70, .93, u), life * mix(.92, 1., u * u), a)) * step(a, life);
    float open = smoothstep(0., .06, a), out_ = 1. - smoothstep(life * .62, life, a + (1. - u) * .25 * life);
    return open * out_ * step(0., a) * step(a, life + aSpeed.w);
  }
  // Near the middle all trails lie on top of each other: there each one is fainter, so that gaps stay dark.
  float room(vec3 p) { if (rising() > .5) return 1.; float k = length(p - aFrom.xyz) * aWay.x / max(length(aSpeed.xyz), .1); return mix(.07, 1., smoothstep(.02, .62, k)); }
  // The half of the ball that is turned to us is brighter: it is round, not a wheel.
  float deep() { return 1. + .42 * (1. - rising()) * aSpeed.z / max(length(aSpeed.xyz), .1); }
  vec3 tint(float u) { vec3 c = mix(aTail.rgb, aBody.rgb, smoothstep(.02, .62, u)); return mix(c, vec3(1., .87, .62), smoothstep(.80, 1., u) * .75); }
`
const GUARD = `
  uniform vec4 uKeepOut[3]; uniform float uRes, uKeep; flat in float vFree;
  // Nothing burns behind the words. What a click launches there stays faint.
  float guard() { if (uKeep <= 0.) return 1.; vec2 p = gl_FragCoord.xy / uRes; float m = 1.;
    for (int i = 0; i < 3; i++) { vec2 q = max(abs(p - uKeepOut[i].xy) - uKeepOut[i].zw, 0.); m *= mix(.02 + .20 * vFree, 1., smoothstep(0., .045, length(q))); } return mix(1., m, uKeep); }
`

// How a shell climbs to `to`: fast at first, almost standing when it arrives. The higher, the longer. `dark`: the beat before it opens.
export const CLIMB = 2.1                // no shell is longer on its way
export function climb(to, random, wanted, start) {
  const from = start ?? [to[0] * (.86 + .14 * random()) + (random() - .5) * 17, 1 + random(), to[2]], height = to[1] - from[1]
  const long = wanted ?? Math.min(CLIMB, 1.0 + height * .008 + .7 * random()), drag = .5, left = Math.exp(-drag * long), e = (1 - left) / drag, last = .16 * height / long
  // Drag and gravity such that it arrives there with the little speed `last`.
  const pull = (height - e * last / left) / (e / left - long), up = (last + pull * (1 - left)) / left
  return { from, speed: [(to[0] - from[0]) / e, up, 0], long, dark: Math.min(.2, long * .13), drag, fall: pull * drag }
}

export function createFireworks(light, uRes, scale = 1) {
  const random = randomSource(2027), instanced = {}
  for (const name of ['aFrom', 'aSpeed', 'aWay', 'aBody', 'aTail']) instanced[name] = new InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4).setUsage(DynamicDrawUsage)
  for (let i = 0; i < LIMIT; i++) instanced.aFrom.array[i * 4 + 3] = 1e6
  const uniforms = { uTime: { value: 0 }, uRes, uFine: light.uFine, uKeepOut: { value: [0, 1, 2].map(() => new Vector4(-9, -9, 0, 0)) }, uGain: { value: 1 }, uKeep: { value: 0 } }
  const make = (position, index) => {
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    if (index) geometry.setIndex(index)
    for (const name in instanced) geometry.setAttribute(name, instanced[name])
    geometry.instanceCount = LIMIT
    return geometry
  }
  const material = (vertexShader, fragmentShader) => new ShaderMaterial({ glslVersion: '300 es', uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
  const position = [], index = [], sparks = []
  for (let i = 0; i <= SEGMENTS; i++) {
      const u = 1 - (1 - i / SEGMENTS) ** 1.35
      position.push(u, -1, 0, u, 1, 0)
      if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2)
    }
  const body = new Mesh(make(position, index), material(`${FLIGHT} uniform float uGain;
      out vec3 vColor; out float vAcross, vU, vWhen; flat out float vSeed;
      void main() {
        vFree = step(aTail.w, 0.); float u = position.x, since, other;
        vec3 p = trail(u, since), q = trail(min(1., u + .012), other), o = trail(max(0., u - .012), other);
        vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.), a = projectionMatrix * viewMatrix * vec4(o, 1.), b = projectionMatrix * viewMatrix * vec4(q, 1.);
        float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
        vec2 way = (b.xy / b.w - a.xy / a.w) * vec2(aspect, 1.); way = length(way) > 1e-6 ? normalize(way) : vec2(0., 1.);
        // Fine at the end, fuller at the burning tip; never thinner than the picture can show.
        float px = abs(aTail.w) * mix(.60, 1.7, u * u) * uRes * uFine / 1440., thin = 1.; if (px < 1.) { thin = px; px = 1.; }
        float half_ = px * 1.9 + .5;
        c.xy += vec2(-way.y / aspect, way.x) * position.y * half_ * 2. / uRes * c.w;
        gl_Position = age() < 0. ? vec4(2., 2., 2., 1.) : c;
        vAcross = position.y * half_ / px; vU = u; vSeed = aWay.w; vWhen = age() - since;
        vColor = tint(u) * aBody.w * deep() * mix(1., 1.5 * u, rising()) * power(u, since) * (.015 + pow(u, mix(1.9, 1.05, smoothstep(1.3, 2.7, aSpeed.w)))) * room(p) * thin * uGain * .10;
      }`, `in vec3 vColor; in float vAcross, vU, vWhen; flat in float vSeed; out vec4 outColor; ${NOISE}${GUARD}
      void main() {
        // Embers do not all burn alike: a soft unevenness that stays where it was left.
        float grain = .62 + .55 * noise2(vec2(vWhen * 24., vSeed * 311.)) + .30 * noise2(vec2(vWhen * 71., vSeed * 97.));
        float fray = smoothstep(0., .16, vU);
        outColor = vec4(vColor * exp(-vAcross * vAcross * 1.5) * mix(1., grain, .75 * (1. - vU * .6)) * fray * guard(), 1.);
      }`))
  // Glitter: embers left in the trail that flare up for an instant, each at its own moment, and sink.
  for (let i = 0; i < GLITTER; i++) sparks.push((i + .5) / GLITTER, i, 0)
  const glitter = new Points(make(sparks), material(`${FLIGHT} uniform float uGain; out vec3 vColor;
    void main() {
      vFree = step(aTail.w, 0.);
      float s = aWay.w * 700. + position.y * 13.7, beat = 2.6 + 2.2 * hash1(s + 9.), turn = floor(uTime * beat + hash1(s) * 7.), when = fract(uTime * beat + hash1(s) * 7.);
      float since, u = clamp(position.x + (hash1(s + turn) - .5) * .5, 0., .985); vec3 p = trail(u, since);
      vec3 j = vec3(hash1(s + turn * 3.), hash1(s + 3. + turn), hash1(s + 7. + turn)) - .5;
      p += j * (.25 + 1.5 * (1. - u)) * min(1., since * 1.6) * 1.3; p.y -= .5 * since * hash1(s + 5.);
      gl_Position = age() < 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
      float flare = smoothstep(0., .12, when) * exp(-when * 4.2), fade = 1. - smoothstep(aWay.z * .75, aWay.z * 1.25, age());
      if (flare * fade < .02) gl_Position = vec4(2., 2., 2., 1.);
      gl_PointSize = max(1.8, (2.0 + 2.2 * hash1(s + 2.)) * sqrt(abs(aTail.w)) * uRes * uFine / 1440.);
      vColor = mix(aBody.rgb, vec3(1., .85, .58), .45 + .4 * hash1(s + 4.)) * aBody.w * flare * fade * smoothstep(.02, .2, age()) * (.35 + 1.1 * u) * 1.5 * room(p) * uGain;
    }`, `in vec3 vColor; out vec4 outColor; ${GUARD} void main() { float r = length(gl_PointCoord - .5) * 2.; outColor = vec4(vColor * exp(-r * r * 2.6) * smoothstep(1., .7, r) * guard(), 1.); }`))
  // The sparks of the trail. Number m leaves the head at second m / rate and stays where it was left.
  const row = new Points(make(Array.from({ length: THROWN }, (_, i) => [i, 0, 0]).flat()), material(`${FLIGHT} uniform float uGain; out vec3 vColor;
    void main() {
      vFree = step(aTail.w, 0.);
      float rate = ${THROWN}. / aSpeed.w, a = age(), m = floor(a * rate) - position.x, s = aWay.w * 700. + m * 3.7, h = hash1(s), t = max(0., m - 1.6 * hash1(s + 5.)) / rate, since = a - t, u = 1. - since / aSpeed.w, late;
      vec3 p = trail(u, late), q = trail(u - 1. / ${THROWN}., late);
      vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.), b = projectionMatrix * viewMatrix * vec4(q, 1.);
      float size = max(1.6, sqrt(abs(aTail.w)) * mix(2.3, 3.8, u * u) * (.65 + .7 * h) * uRes * uFine / 1440.), px = length((c.xy / c.w - b.xy / b.w) * vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.)) * uRes * .5;
      vec3 j = vec3(hash1(s + 1.), hash1(s + 2.), hash1(s + 3.)) - .5;
      p += j * (.04 + min(.9, 1.3 * since)) * clamp(c.w / 110., .25, 1.6);
      gl_Position = m < 0. || a < 0. || a > aWay.z + aSpeed.w ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
      gl_PointSize = size;
      float beat = .55 + .45 * sin(uTime * (9. + 14. * h) + s), gleam = mix(1., beat, smoothstep(.95, .6, u));
      vColor = mix(tint(u), aBody.rgb, .35) * aBody.w * power(u, since) * (.03 + pow(max(u, 0.), mix(1.7, 1., smoothstep(1.3, 2.7, aSpeed.w)))) * room(p) * (.35 + 1.5 * h * h) * gleam * clamp(px / size * 1.5, .16, 1.7) * uGain * 1.6;
      float top = max(vColor.r, max(vColor.g, vColor.b)); vColor /= 1. + .9 * top * smoothstep(.45, .95, 1. - aBody.g / max(aBody.r, 1e-4));      // red stays red
    }`, `in vec3 vColor; out vec4 outColor; ${GUARD} void main() { float r = length(gl_PointCoord - .5) * 2.; outColor = vec4(vColor * exp(-r * r * 2.8) * smoothstep(1., .7, r) * guard(), 1.); }`))
  // The burning tip of every spark.
  const tip = new Points(make([1, 0, 0]), material(`${FLIGHT} uniform float uGain; out vec3 vColor;
    void main() {
      vFree = step(aTail.w, 0.); float since; vec3 p = trail(1., since);
      gl_Position = age() < 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
      gl_PointSize = 9. * abs(aTail.w) * uRes * uFine / 1440.;
      vColor = mix(aBody.rgb, vec3(1., .87, .62), .7) * aBody.w * power(1., 0.) * room(p) * (.8 + .4 * hash1(floor(uTime * 20.) + aWay.w * 50.)) * uGain;
    }`, `in vec3 vColor; out vec4 outColor; ${GUARD} void main() { float r = length(gl_PointCoord - .5) * 2.; outColor = vec4(vColor * (1.5 * exp(-r * r * 22.) + .16 * exp(-r * r * 4.) * smoothstep(1., .6, r)) * guard(), 1.); }`))
  for (const object of [body, row, glitter, tip]) { object.frustumCulled = false; object.renderOrder = -1 }

  // The lowest free place is taken, so that only as many are drawn as are burning.
  const until = new Float64Array(LIMIT).fill(-1), shapes = [body, row, glitter, tip].map(object => object.geometry)
  // The clock of the sparks starts again every quarter of an hour: after hours a second would become too coarse for the graphics card.
  let next = 0, top = 0, epoch = 0, sent = false
  const place = () => {
    const now = light.uTime.value
    for (let k = 0; k < LIMIT; k++, next = (next + 1) % LIMIT) if (until[next] < now) return next
    let first = 0                                      // all are burning: the one that would end first makes room
    for (let k = 1; k < LIMIT; k++) if (until[k] < until[first]) first = k
    return first
  }
  const count = () => { for (const shape of shapes) shape.instanceCount = top; for (const object of [body, row, glitter, tip]) object.visible = top > 0 }
  count()
  const spark = (from, speed, birth, o) => {
    const i = place(); next = (i + 1) % LIMIT; top = Math.max(top, i + 1)
    until[i] = birth + Math.max(o.life * 1.25, o.life + o.trail) + .05
    instanced.aFrom.array.set([...from, birth - epoch], i * 4)
    instanced.aSpeed.array.set([...speed, o.trail], i * 4)
    instanced.aWay.array.set([o.drag, o.fall, o.life, random()], i * 4)
    instanced.aBody.array.set([...o.color, o.light * (.6 + .7 * random())], i * 4)
    instanced.aTail.array.set([...(o.tail ?? o.color.map(c => c * .4)), (o.width ?? 1) * (o.free ? -1 : 1)], i * 4)
  }
  const dirty = () => { for (const name in instanced) { const row = instanced[name]; row.clearUpdateRanges(); if (sent) row.addUpdateRange(0, Math.max(top, 1) * 4); row.needsUpdate = true } sent = true; next = 0; count() }
  return {
    objects: [body, row, glitter, tip], uniforms,
    // One ball of sparks; radius in metres. `deep` below 1 keeps a large one behind the castle.
    burst(at, radius, count, birth, o) {
      const n = Math.max(8, Math.round(count * scale)), spin = random() * 6.28
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + .5) / n, a = i * 2.399963 + spin, r = Math.sqrt(1 - y * y), v = radius * o.drag * (1.06 - (o.loose ?? .18) * random()), j = () => (random() - .5) * .7 / Math.sqrt(n) * 2
        spark(at, [(r * Math.cos(a) + j()) * v, (y + j()) * v, (r * Math.sin(a) + j()) * v * (o.deep ?? 1)], birth + random() * .03, o)
      }
      dirty()
    },
    // Sparks that draw a figure: a ring, a heart. `points`: directions, 1 is the full radius.
    figure(at, points, radius, birth, o) {
      const every = scale < .6 ? 2 : 1
      points.forEach(([x, y, z], i) => { if (i % every) return; const v = radius * o.drag * (1.02 - (o.loose ?? .04) * random()); spark(at, [x * v, y * v, z * v], birth + random() * .02, o) })
      dirty()
    },
    // A single ember without a tail that sways down exactly onto a lamp at second `end`, from the outer side, so that none crosses the castle.
    fall(to, end, o) {
      const long = Math.min(2.6 + random() * .9, end - (o.after ?? -9)), k = EMBER, g = 1.6, e = (1 - Math.exp(-k * long)) / k, from = [to[0] + Math.sign(to[0]) * random() * 5, to[1] + 8 + random() * 7, to[2] - 3 - random() * 6]
      spark(from, [(to[0] - from[0]) / e, (to[1] - from[1] + g / k * (long - e)) / e, (to[2] - from[2]) / e], end - long, { drag: k, fall: g, life: long * LATER, trail: .02, color: GOLD, tail: AMBER.map(c => c * .5), light: 1.5, width: 1.15, ...o })
      dirty()
    },
    // The shell on its way up from behind the castle or from the lake; it opens at second `end`.
    rise(to, end, o) {
      const { from, speed, long, dark, drag, fall } = climb(to, random, o?.long, o?.from)
      spark(from, speed, end - long, { drag, fall, life: long - dark, trail: .46, color: GOLD, tail: AMBER.map(c => c * .5), light: 2.1, width: .85, ...o })
      dirty()
    },
    thin(value) { scale = value },
    update(t) {
      while (top && until[top - 1] < t) top--
      if (t - epoch > 900) { for (let i = 0; i < LIMIT; i++) instanced.aFrom.array[i * 4 + 3] -= 900; epoch += 900; instanced.aFrom.clearUpdateRanges(); instanced.aFrom.needsUpdate = true }
      uniforms.uTime.value = t - epoch
      count()
    },
    get burning() { return top },
    // A handful of sparks that burn at second t, only to show the graphics card its work before the act begins.
    sample(t) {
      for (let i = 0; i < 40; i++) { instanced.aFrom.array.set([i - 20, 30, -60, t - .8], i * 4); instanced.aSpeed.array.set([(i % 7) - 3, 9, 0, 1], i * 4); instanced.aWay.array.set([1, 4, 4, i / 40], i * 4); instanced.aBody.array.set([1, .6, .2, 1], i * 4); instanced.aTail.array.set([1, .3, .1, 1], i * 4) }
      top = 40; uniforms.uTime.value = t; dirty()
    },
    clear() { for (let i = 0; i < LIMIT; i++) instanced.aFrom.array[i * 4 + 3] = 1e6; until.fill(-1); next = top = epoch = 0; sent = false; dirty() },
  }
}
