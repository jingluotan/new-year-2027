import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Mesh, Points, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three'
import { randomSource } from './random.js'
import { DISC, LENS } from './shared.glsl.js'
import { FLIGHT } from './act2.js'
import { ORBIT } from './tunnel.js'

// The plane of the Milky Way, seen on edge: it crosses the view from the upper left to the lower right.
const BAND = `
  const vec3 POLE = vec3(.565, .821, .082);
`
// In the opening the light of the one point reaches the night, first around it, then to the sides. uWake: how far it is (radians), and how awake the sky is.
const WAKE = `
  uniform vec3 uPoint; uniform vec2 uWake;
  float wake(vec3 way) { return uWake.y * smoothstep(0., 1., (uWake.x - distance(normalize(way), uPoint)) / .75); }
`
// Three layers of stars, from faint dust to a few bright ones, then motes close to the camera.
const LAYERS = [
  { count: 30000, band: .72, far: 140, drift: .0010, shift: .004, size: [1.15, .7], light: [.24, .55] },
  { count: 5200, band: .35, far: 100, drift: .0022, shift: .012, size: [1.7, 1.2], light: [.26, .60] },
  { count: 620, band: .15, far: 70, drift: .0040, shift: .028, size: [2.8, 3.0], light: [.55, 1.10] },
]
const MOTES = 420

// Stars all around and nothing else: rich, but darker than anything the story lights up.
export function createSky(lens, sink) {
  const uShift = { value: new Vector2() }, uPulled = { value: 0 }   // seconds since the vortex began to pull
  const uNight = { value: 1 }          // less of it shows through the walls of the tunnel
  const uWake = { value: new Vector2(9, 1) }, uPoint = { value: new Vector3(0, 0, -1) }
  const dome = new Mesh(new SphereGeometry(150, 48, 32), new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, uniforms: { uTime: lens.uTime, uDim: lens.uDim, uShift, uNight, uWake, uPoint },
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: `
      varying vec3 vAt; uniform float uTime, uDim, uNight; uniform vec2 uShift;
      ${BAND}${WAKE}
      float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + 1.), f.x), f.y), f.z); }
      float layers(vec3 p) { return .5 * noise(p) + .25 * noise(p * 2.1 + 7.) + .13 * noise(p * 4.3 + 3.) + .07 * noise(p * 8.7) + .04 * noise(p * 17.); }
      void main() {
        vec3 d = normalize(vAt + vec3(uShift * -.6, 0.));
        float cloud = layers(d * 2.3 + uTime * .002);
        vec3 c = mix(vec3(.0007, .0011, .0038), vec3(.0014, .0025, .0082), smoothstep(.25, .75, cloud));
        // The Milky Way: a soft glow, torn open by dark lanes along its middle.
        float off = dot(d, POLE) + .10 * (layers(d * 3.1 + 5.) - .5), glow = exp(-off * off * 42.), heart = exp(-off * off * 150.);
        float lanes = smoothstep(.34, .60, layers(d * vec3(10., 15., 10.) + 11.));
        c += (vec3(.0024, .0044, .0118) * glow + vec3(.0050, .0062, .0118) * heart) * mix(.40, 1., lanes);
        c += vec3(.0024, .0014, .0036) * glow * smoothstep(.52, .80, layers(d * 4.1 + 21.));
        // The dark gaps in the tunnel take on the colour of the night behind the gold.
        gl_FragColor = vec4((c * uNight + vec3(.001, .0035, .019) * (1. - uNight)) * uDim * wake(vAt), 1.);
      }`,
  }))
  dome.renderOrder = -10
  dome.frustumCulled = false

  const random = randomSource(41), count = LAYERS.reduce((sum, layer) => sum + layer.count, MOTES)
  const position = new Float32Array(count * 3), seed = new Float32Array(count * 2), kind = new Float32Array(count * 4)
  const pole = [.565, .821, .082]
  let i = 0
  for (const layer of LAYERS) for (let k = 0; k < layer.count; k++, i++) {
    const h = random() * 2 - 1, turn = random() * Math.PI * 2, flat = Math.sqrt(1 - h * h)
    let at = [flat * Math.cos(turn), h, flat * Math.sin(turn)]
    if (random() < layer.band) {   // drawn towards the Milky Way
      const off = at[0] * pole[0] + at[1] * pole[1] + at[2] * pole[2], keep = (random() + random() + random() - 1.5) * (random() < .5 ? .14 : .36)
      at = at.map((x, axis) => x - (off - keep) * pole[axis])
      const length = Math.hypot(...at)
      at = at.map(x => x / length)
    }
    const bright = random() ** 5
    position.set(at.map(x => x * layer.far), i * 3)
    seed.set([random(), 0], i * 2)
    kind.set([layer.size[0] + layer.size[1] * bright, layer.light[0] + layer.light[1] * bright, layer.drift, layer.shift], i * 4)
  }
  for (; i < count; i++) {
    position.set([(random() - .5) * 13, random() * 8 - 3, random() * 13 - 7], i * 3)
    seed.set([random(), 1], i * 2)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 2))
  geometry.setAttribute('aKind', new BufferAttribute(kind, 4))
  const points = new Points(geometry, new ShaderMaterial({
    glslVersion: '300 es', uniforms: { ...lens, ...sink, uPulled, uShift, uNight, uWake, uPoint }, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `in vec2 aSeed; in vec4 aKind; uniform float uTime, uDim, uPulled, uNight; uniform vec2 uShift; out vec3 vColor; ${LENS}${ORBIT}${WAKE}
      void main() {
        vec3 p = position; float light, size = 0.; bool star = aSeed.y < .5;
        if (star) {
          // Nearer layers turn a little faster and follow the pointer further: slow parallax.
          float turn = uTime * aKind.z + uShift.x * aKind.w * 2., c = cos(turn), s = sin(turn);
          p = vec3(c * p.x + s * p.z, p.y - uShift.y * aKind.w * 2. * 100., c * p.z - s * p.x);
          size = aKind.x;
          light = aKind.y * (.82 + .18 * sin(uTime * (.4 + aSeed.x) + aSeed.x * 900.));
        } else { p += .35 * vec3(sin(uTime * .13 + aSeed.x * 60.), sin(uTime * .1 + aSeed.x * 91.), cos(uTime * .11 + aSeed.x * 40.)); light = .5; }
        float loose = fract(aSeed.x * 53.), l = clamp((uPulled - .6 - 3.2 * loose) / 2.6, 0., 1.) * step(loose, .62);
        if (l > 0.) {
          float arm = floor(fract(aSeed.x * 73.) * 5.);
          p = orbit(p, arm, ${FLIGHT} * l * l, aSeed.x - .5, 1.);
          light *= (1. + 1.5 * l) * smoothstep(1., .8, l);
        }
        vec4 view = viewMatrix * modelMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = star ? size * uPixel * 1.25 : lens(view, .010 + .012 * aSeed.x, light);
        float tint = fract(aSeed.x * 37.);
        vColor = mix(mix(vec3(.60, .75, 1.), vec3(.90, .94, 1.), fract(aSeed.x * 91.)), vec3(1., .80, .62), step(.82, tint)) * light * uDim * uNight;
        vColor *= wake(star ? p : p - cameraPosition);
        if (l > 0.) vColor = mix(vColor, gild(.82) * light * uDim * uNight, smoothstep(.5, .88, l));
      }`,
    fragmentShader: `in vec3 vColor; out vec4 color; ${DISC} void main() { color = vec4(vColor * disc(), 1.); }`,
  }))
  points.frustumCulled = false
  points.renderOrder = -4
  return { objects: [dome, points], uPulled, uShift, uNight, uWake, uPoint }
}
