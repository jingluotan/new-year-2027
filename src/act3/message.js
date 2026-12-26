// The last message: 欢迎来到 above the new year, in the numerals of the opening. Its dots leave where the card words were and are drawn into the letters, the middle first.
// It is the material of 2026 at the beginning: loose grains, most of them dim, a few large and bright that twinkle, in front of and behind each other. Only the light is another one: festive gold, lit from above.
// It stays for good. A soft shade behind it calms the castle, so that it can be read; its warm light lies on the lake below.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DoubleSide, LinearFilter, Mesh, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, ShaderMaterial, Vector4 } from 'three'
import { randomSource } from '../random.js'
import { figures } from '../year.js'
import { DOT, breathe } from './gather.js'
import { NOISE } from './glsl.js'
import { HORIZON } from './stage.js'

const PLACE = 'gl_Position = vec4((p.x / 1280. - 1.) * uPlace.x, uPlace.z + (uPlace.w - p.y) / 720. * uPlace.y, 0., 1.);'
// Light from above: warm white, champagne, deep gold. Each line has its own top and bottom. `v`: 0 at the top, 1 at the bottom.
const TINT = `uniform vec4 uRows;
  float down(float y) { return y < (uRows.y + uRows.z) * .5 ? (y - uRows.x) / (uRows.y - uRows.x) : (y - uRows.z) / (uRows.w - uRows.z); }
  vec3 tint(float v) { return v < .5 ? mix(vec3(1., .78, .47), vec3(1., .60, .23), smoothstep(-.1, .5, v)) : mix(vec3(1., .62, .25), vec3(1., .42, .085), smoothstep(.5, 1.1, v)); }`
// Grains on one square unit of the picture (at 2560 pixels: on one pixel), as many as in 2026. The thin strokes of the line need more.
const DENSE = .36, FINE = .72

// `plan`: { text, size, x, y } the line, { year, high, top } the figures. `from`: boxes [left, right, top, bottom] of the card words. `times`: { gather, arrive }. `pixels`: how many one unit of the picture gets.
export async function createMessage({ line, year }, { from, times, font, light, uRes, pixels, calm }) {
  const scale = Math.min(1.5, Math.max(.6, pixels)), random = randomSource(2027), drawn = await figures(year.text, font, Math.round(year.high * scale * 1.35), 0, breathe)
  await document.fonts.load(`${Math.round(line.size)}px ${line.font}`, line.text)
  await breathe()
  // Both on one canvas. The figures are as high as planned, but never wider than there is room.
  const letters = [...line.text], canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true }), pad = 60 * scale
  pen.font = `${line.size * scale}px ${line.font}`
  const gap = letters.length > 1 ? line.size * line.space * scale : 0, widths = letters.map(letter => pen.measureText(letter).width), wide = widths.reduce((a, b) => a + b + gap, -gap)
  const fit = Math.min(year.high * scale / drawn.height, year.wide * scale / drawn.width), w = drawn.width * fit, h = drawn.height * fit
  canvas.width = Math.ceil(Math.max(w, wide) + pad * 2); canvas.height = Math.ceil((year.bottom - line.y + line.size) * scale + pad * 2)
  const top = line.y - line.size - pad / scale, middle = canvas.width / 2
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(drawn, middle - w / 2, (year.bottom - top) * scale - h, w, h)
  pen.font = `${line.size * scale}px ${line.font}`; pen.fillStyle = '#fff'
  letters.reduce((x, letter, i) => { pen.fillText(letter, x, (line.y - top) * scale); return x + widths[i] + gap }, middle - wide / 2)
  await breathe()

  const box = new Vector4(line.x, top + canvas.height / scale / 2, canvas.width / scale, canvas.height / scale), half = Math.max(w, wide) / scale / 2, centre = (line.y - line.size + year.bottom) / 2, high = year.bottom - line.y + line.size
  const alpha = pen.getImageData(0, 0, canvas.width, canvas.height).data, position = [], start = [], seed = []
  const inked = (x, y) => alpha[(Math.min(canvas.height - 1, Math.floor(y)) * canvas.width + Math.min(canvas.width - 1, Math.floor(x))) * 4 + 3]
  await breathe()
  const border = (line.y + year.bottom - year.high) / 2, reach = 3 * scale
  for (let y = 0; y < canvas.height; y++) {
    const small = top + y / scale < border, much = small ? FINE : DENSE
    for (let x = 0; x < canvas.width; x++) {
      if (alpha[(y * canvas.width + x) * 4 + 3] < 128 || random() >= much) continue
      const at = [box.x + ((x + random()) / canvas.width - .5) * box.z, box.y + ((y + random()) / canvas.height - .5) * box.w]
      const edge = Math.min(inked(x - reach, y), inked(x + reach, y), inked(x, y - reach), inked(x, y + reach)) < 100 ? 1 : 0
      position.push(...at, edge + (small ? 2 : 0)); seed.push(random(), random(), random(), random())
      // From the words on its own side. Without any words, from a little further out.
      if (!from.length) { start.push(...at.map((v, i) => v + (v - [line.x, centre][i]) * .5 + (random() + random() - 1) * 170)); continue }
      const own = from.filter(b => ((b[0] + b[1]) / 2 < line.x) === (at[0] < line.x)), list = own.length ? own : from, [x0, x1, y0, y1] = list[Math.floor(random() * list.length)]
      start.push(x0 + (x1 - x0) * random(), y0 + (y1 - y0) * random())
    }
    await breathe()
  }
  const soften = async (size, k) => {
    const out = document.createElement('canvas'), brush = out.getContext('2d')
    out.width = Math.ceil(canvas.width * k); out.height = Math.ceil(canvas.height * k)
    if ('filter' in brush) brush.filter = `blur(${size * scale * k}px)`
    brush.drawImage(canvas, 0, 0, out.width, out.height)
    await breathe()
    return out
  }
  const blur = await soften(15, .25), body = await soften(2.2, .5)
  const texture = source => Object.assign(new CanvasTexture(source), { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false })
  const uniforms = {
    uTime: light.uTime, uPlace: light.uPlace, uFine: light.uFine, uRes, uCalm: { value: calm ? 1 : 0 }, uWhen: { value: [times.gather + (calm ? .7 : 0), times.arrive] }, uInk: { value: texture(body) }, uHalo: { value: texture(blur) },
    uBox: { value: box }, uHalf: { value: [line.x, centre, half, high / 2] }, uRows: { value: new Vector4(line.y - line.size * .85, line.y + line.size * .1, year.bottom - h / scale, year.bottom) },
  }
  const program = { glslVersion: '300 es', uniforms, transparent: true, depthTest: false, depthWrite: false }

  const shade = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ ...program, blending: NormalBlending,
    vertexShader: 'out vec2 vAt; uniform vec4 uPlace; uniform float uHalf[4]; void main() { vAt = position.xy * 1.75; vec2 p = vec2(uHalf[0], uHalf[1]) + vAt * vec2(uHalf[2], -uHalf[3]); ' + PLACE + ' }',
    fragmentShader: `in vec2 vAt; out vec4 outColor; uniform float uTime, uWhen[2];
      void main() {
        vec2 q = abs(vAt); float r = pow(pow(q.x, 2.6) + pow(q.y, 2.6), 1. / 2.6);
        outColor = vec4(.004, .006, .018, .93 * (1. - smoothstep(.66, 1.62, r)) * smoothstep(uWhen[0], uWhen[1] - .4, uTime));
      }` }))
  // Behind the grains it is dark, with a soft edge, so that nothing of the castle shines through between them; around them lies a warm glow.
  const GLEAM = 'float gleam(vec2 at) { float x = (at.x + at.y * -.3 - mod(uTime - uWhen[1], 9.) * .9 + 1.6) * 4.2; return step(uWhen[1], uTime) * exp(-x * x) * (1. - uCalm); }'
  // A short bright moment as it stands, together with the salute.
  const SWELL = 'float swell() { float s = uTime - uWhen[1]; return exp(-max(s, 0.) * 1.1) * smoothstep(-.3, .1, s) * (1. - uCalm); }'
  const ink = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ ...program, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: 'out vec2 vUv, vAt; out float vY; uniform vec4 uBox, uPlace; uniform float uHalf[4]; void main() { vUv = uv; vec2 p = uBox.xy + vec2(position.x, -position.y) * uBox.zw; vY = p.y; vAt = (p - vec2(uHalf[0], uHalf[1])) / vec2(uHalf[2], uHalf[3]); ' + PLACE + ' }',
    fragmentShader: `in vec2 vUv, vAt; in float vY; out vec4 outColor; uniform sampler2D uInk, uHalo; uniform float uTime, uWhen[2], uCalm; ${TINT} ${GLEAM} ${SWELL}
      void main() {
        float ink = texture(uInk, vUv).a, halo = texture(uHalo, vUv).a, after = uTime - uWhen[1];
        float laid = smoothstep(0., .9, after + .9 - .35 * length(vAt) * (1. - uCalm));
        vec3 light = tint(clamp(down(vY), 0., 1.)) * (ink * .06 + .20 * pow(4. * ink * (1. - ink), 3.)) + vec3(1., .50, .15) * halo * (1. - .7 * ink) * .10 * (1. + 1.6 * swell() + .7 * gleam(vAt));
        outColor = vec4(light * laid, max(ink * .94, min(.80, halo * 1.9)) * laid);
      }` }))
  // Its light on the lake: upside down below the shore, blurred downwards and broken by the waves. Drawn right after the water (that is why it is not `transparent`), so the sheep and the flowers stand in front of it.
  const glow = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ ...program, transparent: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: `out vec2 vUv; out vec2 vP; uniform vec4 uBox, uPlace; void main() { vUv = uv; vec2 p = uBox.xy + vec2(position.x, -position.y) * uBox.zw; p.y = ${HORIZON.toFixed(1)} + (${HORIZON.toFixed(1)} - p.y) * .75; vP = p; ${PLACE} }`,
    fragmentShader: `in vec2 vUv, vP; out vec4 outColor; uniform sampler2D uHalo; uniform float uTime, uWhen[2], uCalm; ${NOISE} ${SWELL}
      void main() {
        float deep = max(0., vP.y - ${HORIZON.toFixed(1)}), y = 110. * log(1. + deep / 60.);      // waves look wider towards us
        float wave = (noise2(vec2(vP.x * .010 + uTime * .10, y * .22 + uTime * .35)) + noise2(vec2(vP.x * .021 - uTime * .14, y * .47 - uTime * .5)) - 1.) * 1.5;
        float light = 0.;
        for (int i = 0; i < 5; i++) light += texture(uHalo, vUv + vec2(wave * .010, (float(i) - 2.) * .045)).a;
        float glint = .25 + 1.6 * pow(clamp(.5 + .5 * wave, 0., 1.), 3.);
        outColor = vec4(vec3(1., .50, .14) * light / 5. * glint * .60 * exp(-deep / 300.) * smoothstep(0., 14., deep) * smoothstep(-.6, .5, uTime - uWhen[1]) * (1. + 1.2 * swell()), 1.);
      }` }))
  const geometry = new BufferGeometry()
  for (const [name, data, size] of [['position', position, 3], ['aFrom', start, 2], ['aSeed', seed, 4]]) geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size))
  const dots = new Points(geometry, new ShaderMaterial({ ...program, blending: AdditiveBlending, fragmentShader: DOT,
    vertexShader: `in vec2 aFrom; in vec4 aSeed; out vec3 vColour; uniform float uTime, uRes, uFine, uWhen[2], uCalm, uHalf[4]; uniform vec4 uPlace; ${TINT} ${GLEAM} ${SWELL}
      void main() {
        bool small = position.z > 1.5; float edge = small ? position.z - 2. : position.z, k = small ? .3 : 1.;
        vec2 home = position.xy, at = (home - vec2(uHalf[0], uHalf[1])) / vec2(uHalf[2], uHalf[3]);
        float all_ = uWhen[1] - uWhen[0], travel = all_ * .55, late = (all_ - travel) * (.40 * min(1., length(at)) + .60 * aSeed.x), age = uTime - uWhen[0] - late;
        float u = uCalm > .5 ? 1. : clamp(age / travel, 0., 1.), e = 1. - pow(1. - u, 3.), here = smoothstep(.80, 1., u);
        // Straight there, a little bent: down first, then across.
        vec2 p = vec2(mix(aFrom.x, home.x, mix(e * e, e, .55)), mix(aFrom.y, home.y, e));
        // The strokes have a body, as in 2026: grains in front stand a little further out than those behind, and slowly pass each other. A few lie loose beside the edge.
        float deep = aSeed.y * 2. - 1.; vec2 beside = vec2(fract(aSeed.z * 57.3), fract(aSeed.x * 91.7)) - .5;
        p += here * k * ((home - vec2(uHalf[0], uHalf[1])) * deep * .010 + vec2(2.2 * sin(uTime * .35), 0.) * deep * (1. - uCalm) + beside * (3. + 11. * step(.80, aSeed.z)));
        // One in some thirty is large and bright; it twinkles.
        float star = pow(aSeed.w, 14.), px = uPlace.y * uRes / 1440., unit = uRes * uFine / 1440.;
        // A few on the outline are gems: they light up slowly, one here, one there.
        float gem = edge * step(.9986, aSeed.w) * pow(.5 + .5 * sin(uTime * (.5 + .5 * aSeed.y) + aSeed.x * 40.), 4.) * here;
        float grain = max(1.4, mix(1.5, small ? 2.3 : 2.8, here) * unit), dot_ = grain * mix(1., .78 + .44 * fract(aSeed.z * 13.7) + (small ? .4 : .7) * star + (small ? 1. : 2.4) * gem, here);
        float carry = (small ? ${(1 / FINE / scale / scale).toFixed(4)} : ${(1 / DENSE / scale / scale).toFixed(4)}) * px * px / (.28 * grain * grain);
        float born = uCalm > .5 ? smoothstep(uWhen[0], uWhen[1], uTime) : smoothstep(0., .30, u), after = age - travel;
        float twinkle = .62 + .38 * sin(uTime * (1. + 2.5 * aSeed.y) + aSeed.z * 40.), flash_ = pow(max(0., sin(uTime * (.3 + .5 * aSeed.y) + aSeed.z * 230.)), 50.);
        float v = clamp(down(home.y), 0., 1.), light = (small ? .80 : .46) + (small ? 3.6 : 8.5) * star * twinkle + 1.8 * flash_ + .25 * edge + 5. * gem;
        light *= (small ? 1. : .84 + .26 * sin(home.y * .48 + uTime * 1.2)) * (.80 + .35 * aSeed.y) * mix(1.15, .85, v);
        vec3 set_ = tint(v + .16 + .42 * swell() - .45 * star + (fract(aSeed.z * 7.1) - .5) * .6) * carry * light * (small ? 1.05 : 1.10) * (1. + 1.1 * gleam(at)) * (1. + .34 * swell()) * (1. + .5 * exp(-max(after, 0.) * 3.5) * (1. - uCalm));
        vec3 way = vec3(1., .72, .42) * (.17 + 1.3 * pow(fract(aSeed.w * 31.7), 9.));
        vColour = mix(way, set_, here) * born;
        gl_Position = vec4((p.x / 1280. - 1.) * uPlace.x, uPlace.z + (uPlace.w - p.y) / 720. * uPlace.y, 0., 1.);
        gl_PointSize = dot_;
      }` }))
  const objects = [glow, shade, ink, dots]
  objects.forEach((object, i) => { object.frustumCulled = false; object.renderOrder = [-1, 19, 23, 24][i] })
  // Fireworks keep clear of this part of the picture.
  const zone = [line.x - half - 24, line.x + half + 24, line.y - line.size - 10, year.bottom + 24]
  return { objects, zone, count: seed.length / 4, update(t) { for (const object of objects) object.visible = t > times.gather } }
}
