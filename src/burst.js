// The horse becomes light at the end of the tunnel. The sparks, their trails and the three
// lines live in view space so the camera can leave the tunnel behind them.
import {
  AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from 'three'
import { CUE } from './act2.js'
import { lineInk } from './ink.js'
import { randomSource } from './random.js'
import { DISC, LENS, PALETTE } from './shared.glsl.js'

const n = x => x.toFixed(3)
const TRAIL_END = 1.65

// A single flight for each point and its trail. Use the final falling field as the destination,
// so the sparks never have to turn round or cross the picture again to find their places.
const FLIGHT = `
  in vec4 aSeed;
  uniform vec3 uCore;
  uniform float uT, uBlaze, uCalm, uFlow;
  ${LENS}${PALETTE}
  vec3 target() {
    float a = aSeed.y * 6.2832 * 7. + .05 * uT;
    return vec3(vec2(cos(a), sin(a)) * (7. * sqrt(aSeed.z)), 1.5 - mod(48. * aSeed.x - uFlow, 48.));
  }
  float age() {
    float delay = fract(aSeed.w * 41.7);
    return max(0., uT - .74 * delay * delay);
  }
  vec3 flyTo(vec3 to, float t) {
    float k = mix(1.85 + 3.6 * fract(aSeed.z * 57.), 1.55, uCalm);
    float travel = 1. - exp(-k * max(0., t));
    return mix(uCore, to, mix(travel, 1., smoothstep(1.6, 2.8, uT)));
  }
  vec3 spark() {
    float hue = fract(aSeed.w * 17.3 + aSeed.x * 67.);
    if (hue < .12) return vec3(.91, .96, 1.);
    if (hue < .34) return vec3(1., .52, .105);
    vec3 c = spectrum((hue - .34) / .66);
    return pow(c / max(c.r, max(c.g, c.b)), vec3(1.75));
  }
`

const trails = `
  ${FLIGHT}
  out vec3 vColor;
  out vec2 vAt;
  void main() {
    vec3 to = target();
    float t = age(), hot = pow(aSeed.w, 5.);
    float shutter = (.035 + .22 * pow(fract(aSeed.x * 69.), 1.6)) * mix(1., .26, uCalm);
    vec3 head = flyTo(to, t), tail = flyTo(to, t - shutter);
    // Cut at the near plane before projecting. A tip passing the lens leaves its tail in view.
    if (tail.z >= -.6) { gl_Position = vec4(2., 2., 2., 1.); return; }
    if (head.z > -.6) head = mix(tail, head, (-.6 - tail.z) / (head.z - tail.z));
    vec2 along = head.xy / -head.z - tail.xy / -tail.z;
    vec2 normal = vec2(-along.y, along.x) / max(length(along), 1e-6);
    vec3 p = position.x > 0. ? head : tail;
    float depth = -p.z, sharp = (.009 + .018 * hot) * uScale / depth;
    float width = clamp(sharp, 1.35 * uPixel, 9. * uPixel);
    p.xy += normal * position.y * width * depth / uScale;
    gl_Position = projectionMatrix * vec4(p, 1.);
    float light = smoothstep(.015, .14, t) * (1. - smoothstep(.82, ${n(TRAIL_END)}, uT));
    light *= smoothstep(.6, 2., depth) * min(1., sharp / width) * (.42 + 1.8 * hot);
    vColor = spark() * light * uBlaze;
    vAt = position.xy;
  }
`

const vertex = `
  ${FLIGHT}
  in vec3 aEnd, aLine;
  uniform float uTime, uEnd, uLine;
  out vec3 vColor;
  out float vGlint;
  float ease(float a, float b, float x) { return smoothstep(0., 1., clamp((x - a) / (b - a), 0., 1.)); }
  vec3 sway(vec3 p, float t) { return vec3(sin(p.y * 1.3 + t) + sin(p.z * .9 - t * .6), .5 * sin(p.x * 1.1 + t * .8), sin(p.x * .8 - t * .7)) * .5; }
  void main() {
    float t = age(), calm = ease(1.0, 3.2, uT);
    vec3 field = target();
    // Reveal depth as the tails shorten. Return to the original field before the letters gather.
    float falling = ease(.88, 1.55, uT) * (1. - ease(3.05, ${n(CUE.gather)}, uT));
    float closeUp = 1. - ease(3., 7.5, -field.z), distant = ease(12., 26., -field.z);
    float middle = (1. - closeUp) * (1. - distant);
    // Ease into a constant fall without reversing before the drift begins.
    float fall = uT < 2.75 ? pow(max(0., uT - 1.25), 2.) / 3. : uT - 2.;
    field.y -= (.30 + .22 * aSeed.w) * fall;
    float breeze = falling * (1. - .8 * uCalm) * closeUp;
    field.x += .14 * breeze * sin(uT * 1.5 + aSeed.x * 70.);
    field.y -= .15 * breeze * fall;
    float edge = 1. - smoothstep(4.6, 5.5, abs(field.y));
    if (uT > 2.) field.y = mod(field.y + 5.5, 11.) - 5.5;
    edge = mix(edge, 1. - smoothstep(4.6, 5.5, abs(field.y)), ease(2., 2.6, uT));
    field += sway(field, uTime * .5) * .35 * calm;
    vec3 p = flyTo(field, t);
    float twinkle = .75 + .25 * sin(uTime * (1. + 2. * aSeed.w) + aSeed.z * 40.);
    vec3 moon = mix(vec3(.40, .60, 1.), vec3(.78, .86, 1.), aSeed.w), gold = vec3(1., .50, .16);
    vec3 dust = mix(moon, spectrum(aSeed.y * .7), .12);
    float settle = ease(2.1, 4.4, uT);
    vec3 color = mix(spark(), dust, settle);
    float far = exp(min(0., p.z + 8.) * .05) * smoothstep(-46., -26., p.z);
    float light = (.34 + .5 * pow(aSeed.w, 6.)) * far * twinkle;
    light *= ease(.02, .24, t) * mix(1., edge, ease(.7, 1.85, uT));
    light *= mix(2.2 * uBlaze, 1., settle) * (1. - .35 * ease(3.6, 5., uT));
    light *= mix(1., smoothstep(-5.2, -7.4, p.z), ease(3.8, 5., uT));
    float world = .014 + .024 * pow(aSeed.w, 8.);
    // Large, softly focused foreground sparks among the pinpricks.
    float soft = step(.985, fract(aSeed.z * 83.)) * (1. - settle);
    world += .092 * soft;
    light *= 1. - .56 * soft;

    // Distant sparks recede into blue. Small bright drops of gold stay in focus, while
    // a few much closer, out-of-focus flecks pass across them at the speed of the breeze.
    float fleck = fract(aSeed.w * 73.2 + aSeed.z * 19.);
    vec3 amber = mix(vec3(1., .37, .025), vec3(1., .78, .27), aSeed.w);
    vec3 tint = mix(color, moon, .16 + .55 * distant);
    if (fleck < .27) tint = amber;
    color = mix(color, tint, falling);
    vec2 screen = p.xy * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / max(.1, -p.z);
    float shade = 1. - .78 * smoothstep(.42, 1.32, length(screen));
    light *= mix(1., shade * (1. + middle * (.52 * aSeed.w - .36) - .78 * distant), falling);
    float blur = closeUp * smoothstep(.94, .99, fract(aSeed.x * 241. + aSeed.y * 53.));
    world += falling * (.18 * blur + .009 * middle * pow(aSeed.w, 5.) - .075 * distant * soft);
    light *= 1. - .78 * blur * falling;

    // The words. aEnd.z is 1 for the two characters, 2 for the question mark, 0 for dust that keeps falling.
    float inEnd = 0., inLine = 0., late = aSeed.x;
    if (aEnd.z > .5) inEnd = aEnd.z < 1.5 ? ease(${n(CUE.gather)} + .22 * late, ${n(CUE.end)} - .16 + .16 * late, uT)
      : ease(${n(CUE.end)} + .12 + .08 * late, ${n(CUE.ask)} - .08 + .08 * late, uT);
    float across = clamp(aLine.x / 9. + .5, 0., 1.);
    if (aLine.z > .5) inLine = ease(${n(CUE.turn)} + .30 * across + .12 * late, ${n(CUE.line)} - .42 + .30 * across + .12 * late, uT);
    if (aLine.z < .5 && aEnd.z > .5) inEnd *= 1. - ease(${n(CUE.turn)} + .1 * late, ${n(CUE.turn)} + .9 + .2 * late, uT);
    float slide = -.36 * ease(${n(CUE.end)}, ${n(CUE.ask)}, uT);
    vec3 end = vec3((aEnd.xy + vec2(slide, 0.)) * uEnd, -8. + (aSeed.z - .5) * .16);
    vec3 line = vec3(aLine.xy * uLine, -8. + (aSeed.z - .5) * .12);
    float loose = 4. * (inEnd * (1. - inEnd) * (1. - inLine) + inLine * (1. - inLine));
    p = mix(mix(p, end, inEnd), line, inLine);
    p += (sway(p * 1.2 + aSeed.xyz * 2., uTime) * .55 + (aSeed.wzy - .5) * vec3(.5, .9, 1.4)) * loose;
    float word = max(inEnd, inLine);
    p += sway(p * 2.2 + aSeed.xyz * 6., uTime * .9) * .010 * word;
    // Silver-blue first; then the warmth walks through the line from left to right.
    float warm = ease(${n(CUE.warm)}, ${n(CUE.gold)}, uT + (.5 - across) * 1.1 + (late - .5) * .3) * ease(${n(CUE.warm)} - .4, ${n(CUE.warm)} + .2, uT);
    float front = warm * (1. - warm) * 4.;
    vec3 letters = mix(mix(vec3(.26, .48, 1.), vec3(.62, .78, 1.), aSeed.w), mix(gold, vec3(1., .74, .42), aSeed.w), warm * inLine);
    float glint = .30 + 1.9 * pow(aSeed.w, 14.) * twinkle;
    color = mix(color, letters, word);
    light = mix(light * (1. - .45 * ease(${n(CUE.gather)}, ${n(CUE.end)}, uT)), glint * (1. + .55 * front * inLine), word);
    world = mix(world, .0112, word);

    // Outwards in every direction, into the dark.
    float go = clamp((uT - ${n(CUE.leave)} - .22 * aSeed.y) / ${n(CUE.dark - CUE.leave - .24)}, 0., 1.);
    vec3 fly = normalize(vec3(p.xy * vec2(.35, .9) + (aSeed.xz - .5) * 2.4, (aSeed.w - .35) * 3.));
    p += fly * go * go * (3. + 7. * aSeed.z) + sway(p + aSeed.xyz, uTime) * .5 * go;
    light *= (1. - go) * (1. - go);

    vec4 view = vec4(p, 1.);
    gl_Position = projectionMatrix * view;
    gl_PointSize = lens(view, world, light);
    vGlint = step(.997, fract(aSeed.y * 91. + aSeed.w)) * middle * falling * twinkle;
    gl_PointSize += 26. * uPixel * vGlint;
    vColor = color * light * 2.1;
  }
`

export async function createBurst(hero, count, ending, lens, reduced, flow) {
  const [first, asked, last] = ending, random = randomSource(1231), geometry = hero.geometry
  await document.fonts.load('400 200px "Noto Serif SC"', asked + last)
  // Set on one grid, so the two characters do not change when the question mark arrives.
  const two = lineInk(first), mark = lineInk(asked.slice(first.length)), whole = lineInk(last)
  const end = new Float32Array(count * 3), line = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const share = random()
    if (share < .60) { const [x, y] = two(random); end.set([x, y, 1], i * 3) }
    else if (share < .68) { const [x, y] = mark(random); end.set([x + first.length / 2 + .5, y, 2], i * 3) }
    if (random() < .80) { const [x, y] = whole(random); line.set([x, y, 1], i * 3) }
  }
  geometry.setAttribute('aEnd', new BufferAttribute(end, 3))
  geometry.setAttribute('aLine', new BufferAttribute(line, 3))
  const uniforms = {
    ...lens, uFocus: { value: 8 }, uCore: { value: new Vector3() }, uT: { value: 0 },
    uBlaze: { value: 1 }, uCalm: { value: reduced ? 1 : 0 }, uFlow: { value: flow }, uEnd: { value: 1 }, uLine: { value: 1 },
  }
  const look = { glslVersion: '300 es', uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }
  const points = new Points(geometry, new ShaderMaterial({
    ...look, vertexShader: vertex,
    fragmentShader: `in vec3 vColor; in float vGlint; out vec4 color; ${DISC}
      void main() {
        float light = disc();
        if (vGlint > 0.) {
          vec2 p = abs(gl_PointCoord - .5) * 2.;
          float rays = exp(-min(p.x, p.y) * 24. - length(p) * 3.);
          light = exp(-dot(p, p) * (2.6 + 44. * vGlint)) + rays * vGlint;
        }
        color = vec4(vColor * light, 1.);
      }`,
  }))

  // Only the nearer sparks leave trails. Their seeds are a subset of the point seeds.
  const square = new PlaneGeometry(2, 2), quads = new InstancedBufferGeometry()
  quads.setAttribute('position', square.attributes.position)
  quads.setIndex(square.index)
  const seeds = geometry.attributes.aSeed.array, subset = []
  for (let i = 0; i < count; i += 3) {
    const depth = (48 * seeds[i * 4] - flow + 48) % 48
    if (depth < 17) subset.push(...seeds.subarray(i * 4, i * 4 + 4))
  }
  const total = subset.length / 4
  quads.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(subset), 4))
  quads.instanceCount = total
  const lines = new Mesh(quads, new ShaderMaterial({
    ...look, side: DoubleSide, vertexShader: trails,
    fragmentShader: `in vec3 vColor; in vec2 vAt; out vec4 color;
      void main() {
        float s = .5 + .5 * vAt.x, r = vAt.y * vAt.y;
        float light = s * s * (1. - smoothstep(.89, 1., s));
        color = vec4(vColor * light * (exp(-r * 7.) + .16 * exp(-r * 2.)), 1.);
      }`,
  }))
  const night = new Mesh(square, new ShaderMaterial({
    ...look,
    vertexShader: `uniform vec3 uCore; out vec2 vAt;
      void main() { vAt = position.xy; gl_Position = projectionMatrix * vec4(uCore + position * 14., 1.); }`,
    fragmentShader: `uniform float uT; in vec2 vAt; out vec4 color;
      void main() {
        float d = dot(vAt, vAt);
        vec3 haze = vec3(.0014, .003, .013) * exp(-4. * d) + vec3(.003, .008, .032) * exp(-30. * d);
        // Keep a little blue light in the distance, with darkness around the sides.
        vec2 axis = vec2(vAt.x - .52 * vAt.y, vAt.y);
        haze *= mix(1., .24 + .32 * exp(-dot(axis, axis) * 68.), smoothstep(.95, 1.58, uT));
        float pin = (.92 * exp(-d * 3200.) + .22 * exp(-d * 290.)) * (1. - smoothstep(.06, .43, uT));
        color = vec4((haze + pin * vec3(.76, .84, 1.)) * smoothstep(0., .10, uT) * (1. - smoothstep(1.8, 4.2, uT)), 1.);
      }`,
  }))
  const objects = [points, lines, night]
  for (const object of objects) { object.frustumCulled = false; object.renderOrder = 8; object.visible = false }
  return {
    objects, uniforms,
    thin(scale) { quads.instanceCount = Math.floor(total * scale) },
    update(t) {
      uniforms.uT.value = t
      lines.visible = t < TRAIL_END
      night.visible = t < 4.2
    },
    // `width`: how much of the world is visible at the distance of the words.
    fit(width) {
      uniforms.uEnd.value = Math.min(1.75, width * .86 / 3.2)
      uniforms.uLine.value = Math.min(.80, width * .88 / last.length)
    },
  }
}
