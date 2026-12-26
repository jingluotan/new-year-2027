// The opening: black, one point of light, and out of it the title of the film, a question in the middle of the screen, with a small line below it ("jingluoyun 出品").
// The words are made of the particles of hero.js; here is where they stand on the page, a faint ink that closes the strokes, the clear letters of the small line, and the point.
// `uShow` is the clock of the opening (Dawn in timeline.js), `uGo` the seconds since the words leave.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, LinearFilter, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { inkOf, pickInk } from './ink.js'
import { randomSource } from './random.js'
import { LENS } from './shared.glsl.js'
import { BORN, POINT, STANDS } from './timeline.js'

const FINER = 2, WIDER = .13, SIGNED = .05, n = x => x.toFixed(3)      // WIDER: space between two letters of the question, in letters. SIGNED: share of the particles that lie in the small line
const DENSE = .80             // grains on one pixel of ink

// The figures of the film have the Latin letters of western Europe; a name with any other letter is set in the Chinese font as a whole, never mixed.
export const creditFont = text => (/^[\u0020-\u00ff\u0131\u0152\u0153\u2010-\u2026\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]*$/.test(text) ? 'Cormorant, ' : '') + '"Noto Serif SC", serif'
export const LINE_WEIGHT = 600, LINE_FONT = 'Cormorant, "Noto Serif SC", serif'

// The credit set for a size of 1: Latin and Chinese letters side by side. Cormorant's small letters are low, so they are set larger and closer;
// the Chinese ones are a little smaller, wider apart, and stand on the same line as the feet of the Latin ones. Gives every letter its place, size and rise.
const HAN = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/
export function setCredit(credit, measure) {
  const slim = creditFont(credit).startsWith('Cormorant'), letters = []
  let x = 0, gap = 0
  for (const letter of credit) {
    if (letter === ' ') { gap = Math.max(gap, .40); continue }
    const han = HAN.test(letter), size = han ? .94 : slim ? 1.24 : 1
    if (letters.length) x += gap
    letters.push({ letter, x, size, rise: han ? .035 : 0 })
    x += measure(letter) * size
    gap = han ? .13 : .045
  }
  return { letters, wide: x }
}

// The question set for a size of 1, letter by letter. `measure` gives the width of a letter and how far its ink reaches: left and right of its origin, above and below the line.
export function setLine(text, measure) {
  const letters = []
  let x = 0, left = 0, right = 0, up = 0, low = 0
  for (const letter of text) {
    const ink = measure(letter)
    if (letter !== ' ') {
      if (!letters.length) left = x - ink.left
      right = x + ink.right; up = Math.max(up, ink.up); low = Math.max(low, ink.low)
      letters.push({ letter, x })
    }
    x += ink.width + (letter === ' ' ? 0 : WIDER)
  }
  return { letters, left, wide: right - left, up, low }
}

// Where a line may be broken: between words, never after 的 and never before a particle or a closing mark.
const CLINGS = /^[了吗呢吧啊呀嘛的地得着过们，。！？、；：…”’）》」』,.!?;:)]|^[好完到]$/, HOLDS = /[的地得和与及在把被这那“‘（《「『(]$/
function pieces(text) {
  const words = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)].map(part => part.segment) : text.match(/[!-ÿ]+|\s+|[^!-ÿ\s]/g) ?? []
  const out = []
  for (const word of words) {
    if (out.length && (/^\s/.test(word) || CLINGS.test(word) || HOLDS.test(out.at(-1)))) out[out.length - 1] += word
    else out.push(word)
  }
  return out
}
// A text in `count` lines: the longest one as short as can be, and best broken after a comma.
export function breakLine(text, count, long = line => [...line].length) {
  const parts = pieces(text)
  if (count === 1 || parts.length < count) return count === 1 ? [text] : null
  let best = null, least = Infinity
  const go = (from, left, lines) => {
    if (left === 1) {
      const all = [...lines, parts.slice(from).join('').trim()], most = Math.max(...all.map(long)) + all.slice(0, -1).filter(line => !/[，。！？；：、,.!?;:]$/.test(line)).length * 1.2
      if (most < least) { least = most; best = all }
      return
    }
    for (let to = from + 1; to <= parts.length - left + 1; to++) go(to, left - 1, [...lines, parts.slice(from, to).join('').trim()])
  }
  go(0, count, [])
  return best
}

// The question on a page of this size, in CSS pixels: its lines, set, and the size of its letters. One line of ten letters is 60 % of a wide screen; a longer one takes more of it, then
// gets smaller, then wraps. On an upright screen it takes the lines that make it largest.
const STEP = 1.42             // from line to line, in letters
export function askPlaces(width, height, question, measure) {
  if (!question) return { size: 0, lines: [], bottom: height / 2 }
  const upright = width < height, most = upright ? Math.min(width * .125, height * .12) : Math.min(width * .066, height * .17), room = width - 2 * Math.max(16, width * (upright ? .07 : .08))
  const ways = [1, 2, 3, 4].map(count => breakLine(question, count, line => setLine(line, measure).wide)).filter(Boolean).map(lines => {
    const set = lines.map(line => setLine(line, measure)), wide = Math.max(.5, ...set.map(line => line.wide))
    const good = upright ? room / wide : Math.max(width * .6 / wide, Math.min(width * .044, room / wide))
    return { lines: set, size: Math.min(most, good, height * .5 / (STEP * lines.length)) }
  })
  let way = ways[0]
  if (upright) { for (const other of ways) if (other.size > way.size * 1.12) way = other
  } else way = ways.find(other => other.size >= width * .036) ?? ways.reduce((a, b) => b.size > a.size ? b : a)
  if (!upright && way.lines.length > 1) way.size = Math.min(way.size, width * .05)
  const { lines, size } = way, first = lines[0], last = lines.at(-1), high = (first.up + last.low + STEP * (lines.length - 1)) * size, top = (height - high) / 2
  // The ink stands exactly in the middle, every line for itself.
  return { size, top, bottom: top + high, lines: lines.map((line, i) => ({ ...line, x: width / 2 - (line.left + line.wide / 2) * size, row: top + (first.up + STEP * i) * size })) }
}
// The small line stands centred below, `above` being what it stands under. A long name gets smaller.
export function signPlace(width, height, above, size, wide) {
  const full = Math.max(13, Math.min(height * .019, size ? size * .36 : height)), sign = Math.min(full, (width - 2 * Math.max(16, width * .07)) / Math.max(1, wide))
  return { size: sign, x: (width - wide * sign) / 2, row: Math.min(above + Math.max(30, size * .62, height * .034) + full, height * .92) }
}

export function createTitle({ question, credit }, contour, lens, hero, reduced) {
  const canvas = document.createElement('canvas'), texture = new CanvasTexture(canvas), face = '400 100px ' + creditFont(credit), lineFace = `${LINE_WEIGHT} 100px ${LINE_FONT}`
  texture.generateMipmaps = false; texture.minFilter = LinearFilter
  let foot = 0                                         // the lower edge of the figures, in metres from the middle
  for (const { points } of contour) for (const [, y] of points) foot = Math.min(foot, y)
  const uniforms = { ...lens, uCentre: hero.uniforms.uCentre, uShow: hero.uniforms.uShow, uGo: { value: -1 }, uCalm: { value: reduced ? 1 : 0 }, uMap: { value: texture }, uBox: { value: new Vector3(1, 1, 0) }, uAt: { value: new Vector3() } }
  const material = (vertexShader, fragmentShader) => new ShaderMaterial({ glslVersion: '300 es', uniforms, vertexShader, fragmentShader, transparent: true, side: DoubleSide, depthTest: false, depthWrite: false, blending: AdditiveBlending })

  // The ink. uBox: its width and height, and where the small line begins, from below. It comes when the particles have arrived, and goes in flakes.
  const words = new Mesh(new PlaneGeometry(1, 1), material(`
    uniform vec3 uCentre, uAt, uBox; out vec2 vAt, vHere;
    void main() { vAt = uv; vHere = position.xy * uBox.xy; gl_Position = projectionMatrix * viewMatrix * vec4(uCentre + uAt + vec3(vHere, 0.), 1.); }`, `
    in vec2 vAt, vHere; uniform sampler2D uMap; uniform float uShow, uGo; uniform vec3 uBox; out vec4 color;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
    void main() {
      float asks = step(uBox.z, vAt.y), breath = .5 - .5 * cos(max(uShow - ${n(STANDS)}, 0.) * 1.35);
      float left = uGo < 0. ? 1. : 1. - smoothstep(-.15, .15, uGo * mix(3.2, 6., asks) - noise(vHere * 22.));
      vec3 ink = mix(vec3(1., .80, .58) * .58, mix(vec3(.46, .66, 1.), vec3(1., .74, .52), smoothstep(.1, .9, vAt.x)) * .17 * (1. + .3 * breath), asks);
      color = vec4(ink * texture(uMap, vAt).a * smoothstep(${n(STANDS - .9)}, ${n(STANDS)}, uShow) * left, 1.);
    }`))

  // The point of light. It comes out of the black, breathes once, grows brighter, and gives itself to the particles.
  const one = new BufferGeometry(); one.setAttribute('position', new BufferAttribute(new Float32Array(3), 3))
  const point = new Points(one, material(`
    uniform vec3 uCentre; uniform float uShow, uCalm; out vec3 vColor; ${LENS}
    void main() {
      float t = uShow - ${n(POINT)}, span = ${n(BORN - POINT)}, light = smoothstep(0., .5, t) * (.42 + .20 * smoothstep(.3, span, t) + .30 * pow(sin(3.14159 * clamp((t - .15) / (span - .15), 0., 1.)), 2.));
      light = (light + .75 * smoothstep(span - .15, span + .5, t)) * (1. - smoothstep(${n(BORN + .6 - POINT)}, ${n(STANDS - .5 - POINT)}, t));
      vec4 view = viewMatrix * vec4(uCentre, 1.); gl_Position = projectionMatrix * view;
      float same = 1.; gl_PointSize = lens(view, .30, same); vColor = vec3(1., .85, .62) * light;
    }`, `in vec3 vColor; out vec4 color; void main() { float r = length(gl_PointCoord - .5) * 2.; color = vec4(vColor * (3.6 * exp(-r * r * 380.) + .42 * exp(-r * r * 40.) + .05 * exp(-r * r * 7.) * smoothstep(1., .5, r)), 1.); }`))
  const objects = question || credit ? [words, point] : [point]
  for (const object of objects) { object.frustumCulled = false; object.renderOrder = 6 }

  return {
    objects, uniforms,
    // `eye`: the camera as it stands while the page waits. Gives the places in CSS pixels.
    resize(width, height, ratio, eye) {
      const metre = eye.position.distanceTo(uniforms.uCentre.value) * 2 * Math.tan(eye.fov * Math.PI / 360) / height       // one pixel of the page where the words hang
      const ink = canvas.getContext('2d', { willReadFrequently: true })
      const measure = letter => { ink.font = lineFace; const m = ink.measureText(letter); return { width: m.width / 100, left: m.actualBoundingBoxLeft / 100, right: m.actualBoundingBoxRight / 100, up: m.actualBoundingBoxAscent / 100, low: m.actualBoundingBoxDescent / 100 } }
      ink.textBaseline = 'alphabetic'
      const ask = askPlaces(width, height, question, measure)
      ink.font = face
      const signed = setCredit(credit, letter => ink.measureText(letter).width / 100), sign = signPlace(width, height, question ? ask.bottom : height / 2 - foot * hero.uniforms.uYear.value / metre, ask.size, signed.wide)
      if (!question && !credit) return { ask, sign: null }
      const boxes = [...ask.lines.map(line => [line.x + line.left * ask.size, line.x + (line.left + line.wide) * ask.size]), ...credit ? [[sign.x, sign.x + signed.wide * sign.size]] : []], pad = 12
      const left = Math.min(...boxes.map(box => box[0])) - pad, right = Math.max(...boxes.map(box => box[1])) + pad, top = (question ? ask.top : sign.row - sign.size * 1.3) - pad, low = (credit ? sign.row + sign.size * .6 : ask.bottom) + pad
      const fine = Math.min(4, ratio * FINER), split = question ? credit ? (ask.bottom + sign.row - sign.size * 1.1) / 2 : low : top       // here the question ends and the small line begins
      canvas.width = Math.ceil((right - left) * fine); canvas.height = Math.ceil((low - top) * fine)
      ink.fillStyle = '#fff'; ink.textBaseline = 'alphabetic'
      ink.font = lineFace.replace('100px', ask.size * fine + 'px')
      for (const line of ask.lines) for (const { letter, x } of line.letters) ink.fillText(letter, (line.x + x * ask.size - left) * fine, (line.row - top) * fine)
      for (const { letter, x, size, rise } of signed.letters) { ink.font = face.replace('100px', sign.size * fine * size + 'px'); ink.fillText(letter, (sign.x + x * sign.size - left) * fine, (sign.row - top - rise * sign.size) * fine) }
      texture.dispose(); texture.needsUpdate = true
      uniforms.uBox.value.set(canvas.width / fine * metre, canvas.height / fine * metre, 1 - (split - top) / (low - top))
      uniforms.uAt.value.set((left + canvas.width / fine / 2 - width / 2) * metre, (height / 2 - top - canvas.height / fine / 2) * metre, 0)
      if (!question) return { ask, sign }
      // A place in the ink for every particle.
      const random = randomSource(927), found = inkOf(canvas, 2), border = (split - top) * fine, pool = low => { const keep = list => { const out = []; for (let i = 0; i < list.length; i += 2) if (list[i + 1] > border === low) out.push(list[i], list[i + 1]); return out }; return { edge: keep(found.edge), body: keep(found.body) } }
      const large = pool(false), small = pool(true), much = pool => pool.edge.length + pool.body.length, places = []
      if (!much(large)) return { ask, sign }
      for (let i = 0; i < hero.count; i++) {
        const tiny = much(small) && random() < SIGNED, from = tiny ? small : large, [x, y] = pickInk(from, random, Math.min(.9, 1.12 * from.edge.length / much(from)))
        places.push([(x / fine + left - width / 2) * metre, (height / 2 - y / fine - top) * metre, (random() - .5) * .05, tiny ? .12 : 1])
      }
      const pixels = much(large) / 2 / (FINER * FINER) * Math.min(1, (ratio * FINER / fine) ** 2), wanted = pixels * DENSE / (1 - SIGNED), shown = Math.min(hero.count, wanted)
      hero.write(places, shown, Math.min(2, wanted / shown))
      return { ask, sign }
    },
    dispose() { texture.dispose(); canvas.width = canvas.height = 1 },
  }
}
