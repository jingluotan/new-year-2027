// The writing: real brush glyphs made of fine dots, laid down in the order of the strokes. The dots sink from the sky into each stroke and stay there.
// A faint ink behind them keeps the strokes closed.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, RedFormat, ShaderMaterial, Vector4 } from 'three'
import '@fontsource/ma-shan-zheng/400.css'
import '@fontsource/great-vibes/latin-400.css'
import { randomSource } from '../random.js'
import { DOT, FLIGHT, breathe } from './gather.js'
import { writingOrder } from './strokes.js'
import { CUE, writing } from './timeline.js'

const texture = (source, mips) => Object.assign(new CanvasTexture(source), { minFilter: mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, generateMipmaps: mips })

// `pixels`: how many of them one unit of the picture gets.
// `calm`: they only fade when they leave.
export async function createWords(plan, light, uRes, pixels, strokes, calm = false) {
  const uLeave = { value: 1e6 }                         // the second at which all of them go
  const lines = [plan.title, plan.closing, ...plan.left, ...plan.right].filter(line => line.text.trim())
  await Promise.all(lines.map(line => document.fonts.load(`${Math.round(line.size)}px ${line.font}`, line.text)))
  const scale = Math.min(1.5, Math.max(.5, pixels)), random = randomSource(9), objects = [], parts = new Map()
  for (const line of lines) {
    await breathe()
    const size = line.size * scale, canvas = document.createElement('canvas'), pad = Math.ceil(size * .75)
    let ink = canvas.getContext('2d', { willReadFrequently: true })
    ink.font = `${size}px ${line.font}`
    const box = ink.measureText(line.text), wide = Math.ceil(box.actualBoundingBoxLeft + box.actualBoundingBoxRight), up = Math.ceil(size), down = Math.ceil(size * .5)
    canvas.width = wide + pad * 2; canvas.height = up + down + pad * 2
    ink = canvas.getContext('2d', { willReadFrequently: true })
    ink.font = `${size}px ${line.font}`
    ink.fillStyle = '#fff'
    const start = pad + box.actualBoundingBoxLeft
    ink.fillText(line.text, start, pad + up)
    const glyphs = [...line.text].map((char, i, all) => ({ char, x: start + ink.measureText(all.slice(0, i).join('')).width, w: ink.measureText(char).width }))
    await breathe()
    const order = await writingOrder(canvas, glyphs, strokes)
    await breathe()
    // The middle of the letters sits on y, not the middle of the canvas.
    const middle = line.y + ((box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2 - (up - down) / 2) / scale
    const middleX = line.x + (line.align === 'left' ? wide / 2 : line.align === 'right' ? -wide / 2 : 0) / scale
    const uniforms = {
      uTime: light.uTime, uPlace: light.uPlace, uInk: { value: null }, uHalo: { value: null }, uOrder: { value: null }, uGold: { value: line.gold }, uLight: { value: line.light },
      uSpan: { value: [1e6, 1] }, uLeave, uBox: { value: new Vector4(middleX, middle, canvas.width / scale, canvas.height / scale) },
    }
    const blur = document.createElement('canvas'), k = .25
    blur.width = Math.ceil(canvas.width * k); blur.height = Math.ceil(canvas.height * k)
    const soft = blur.getContext('2d')
    if ('filter' in soft) soft.filter = `blur(${size * .085 * k}px)`
    soft.drawImage(canvas, 0, 0, blur.width, blur.height)
    uniforms.uInk.value = texture(canvas, true); uniforms.uHalo.value = texture(blur, false)
    uniforms.uOrder.value = Object.assign(new DataTexture(order.bytes, canvas.width, canvas.height, RedFormat), { unpackAlignment: 1, flipY: true, needsUpdate: true })
    await breathe()
    const object = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      glslVersion: '300 es', uniforms, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: 'out vec2 vUv, vPx; uniform vec4 uBox, uPlace; void main() { vUv = uv; vPx = position.xy * uBox.zw; vec2 p = uBox.xy + vec2(position.x, -position.y) * uBox.zw; gl_Position = vec4((p.x / 1280. - 1.) * uPlace.x, uPlace.z + (uPlace.w - p.y) / 720. * uPlace.y, 0., 1.); }',
      fragmentShader: `in vec2 vUv, vPx; out vec4 outColor; uniform sampler2D uInk, uHalo, uOrder; uniform float uGold, uLight, uTime, uLeave, uSpan[2]; uniform vec4 uBox;
        void main() {
          float ink = texture(uInk, vUv).a, halo = texture(uHalo, vUv).a, up = smoothstep(-.32, .32, vPx.y / (uBox.w * .55));
          vec3 c = mix(mix(vec3(1., .74, .40), vec3(1., .90, .68), up), mix(vec3(1., .40, .085), vec3(1., .74, .36), up), uGold);
          vec3 l = c * ink * .24 * uLight + mix(vec3(1., .52, .20), vec3(1., .42, .11), uGold) * halo * (1. - ink) * .11 * uLight;
          float laid = smoothstep(.0, .25, uTime - uSpan[0] - texture(uOrder, vUv).r * uSpan[1]) * (1. - smoothstep(0., ${calm ? '1.4' : '.8'}, uTime - uLeave));
          outColor = vec4(l * laid, max(ink, min(.62, halo * 1.3)) * laid);
        }`,
    }))
    object.frustumCulled = false
    object.renderOrder = 20
    objects.push(object)
    parts.set(line, { effort: order.effort, uniforms, box: uniforms.uBox.value, canvas, order, scale })
  }
  // When each line is written; then the sparks that will meet the brush.
  const efforts = side => side.map(line => parts.get(line).effort), plan_ = writing(efforts(plan.left), efforts(plan.right))
  const cards = [...plan.left, ...plan.right]
  cards.forEach((line, i) => { parts.get(line).uniforms.uSpan.value = plan_.lines[i] })
  if (parts.has(plan.title)) parts.get(plan.title).uniforms.uSpan.value = [CUE.title, 1.7]
  if (parts.has(plan.closing)) parts.get(plan.closing).uniforms.uSpan.value = [CUE.closing, 1.0]
  for (const [line, { canvas, order, box, uniforms }] of parts) {
    await breathe()
    // One dot in every small cell that holds ink: even, and the outline stays where the brush drew it.
    const { width, height } = canvas, alpha = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data, cell = scale < .8 ? 1.0 : 1.3
    const [from, long] = uniforms.uSpan.value, position = [], when = [], seed = [], edge = []
    await breathe()
    const inked = (x, y) => alpha[(Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x))) * 4 + 3]
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) for (let k = 0; k < 4; k++) {
        const px = x + random() * cell, py = y + random() * cell
        if (inked(px, py) < 150) continue
        position.push(box.x + (px / width - .5) * box.z, box.y + (py / height - .5) * box.w, (.5 - py / height) * box.w / line.size)
        when.push(from + order.bytes[Math.floor(py) * width + Math.floor(px)] / 255 * long + .03); seed.push(random())
        edge.push(Math.min(inked(px - 2, py), inked(px + 2, py), inked(px, py - 2), inked(px, py + 2)) < 100 ? 1 : 0)
        break
      }
      await breathe()
    }
    await breathe()
    const geometry = new BufferGeometry()
    for (const [name, data, size] of [['position', position, 3], ['aWhen', when, 1], ['aSeed', seed, 1], ['aEdge', edge, 1]]) geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size))
    const rise = line.gold ? 1.5 : .9, points = new Points(geometry, new ShaderMaterial({
      glslVersion: '300 es', transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, fragmentShader: DOT,
      uniforms: { uTime: light.uTime, uPlace: light.uPlace, uFine: light.uFine, uRes, uDot: { value: 1.85 }, uCell: { value: cell / scale }, uGold: { value: line.gold }, uLight: { value: line.light }, uSeed: { value: random() * 50 }, uLeave },
      vertexShader: `in float aWhen, aSeed, aEdge; out vec3 vColour; uniform float uTime, uRes, uFine, uDot, uCell, uGold, uLight, uSeed, uLeave; uniform vec4 uPlace; ${FLIGHT}
        void main() {
          float u = flight(aWhen, ${rise.toFixed(1)}, aSeed), open = 1. - still(u), k = own(aSeed * 91.7), q = own(aSeed * 37.3), turn = aSeed * 6.2832 + open * (2.2 + k * 2.);
          vec2 p = position.xy + vec2(cos(turn) * (30. + 120. * k), -(40. + 260. * q) + sin(turn) * 40.) * open * ${line.gold ? '1.5' : '.55'};
          float px = uPlace.y * uRes / 1440., dot_ = max(1.4, uDot * uRes * uFine / 1440.), up = smoothstep(-.32, .32, position.z);
          vec3 c = mix(mix(vec3(1., .74, .40), vec3(1., .90, .68), up), mix(vec3(1., .40, .085), vec3(1., .74, .36), up), uGold);
          float gleam = (position.x - mod(uTime * 170. + uSeed * 60., 5200.) + 1300.) / 90.;
          vColour = glow(c * uLight * carry(uCell * uCell, px, dot_) * (.66 + .34 * aEdge) * (1. + .6 * exp(-gleam * gleam) + 1.5 * pow(max(0., sin(uTime * (.5 + .6 * q) + aSeed * 2300.)), 40.)), u, aSeed, aWhen, .35);
          // They leave: every dot lets go in its own moment, drifts up a little and goes out.
          float gone = max(uTime - uLeave - .55 * q, 0.);
          ${calm ? '' : 'p += vec2((k - .5) * 46., -(24. + 60. * own(aSeed * 71.3))) * gone * gone;'}
          vColour *= 1. - smoothstep(0., ${calm ? '1.4' : '1.15'}, gone);
          gl_Position = u <= 0. || gone > 1.5 ? vec4(2., 2., 2., 1.) : vec4((p.x / 1280. - 1.) * uPlace.x, uPlace.z + (uPlace.w - p.y) / 720. * uPlace.y, 0., 1.);
          gl_PointSize = dot_;
        }`,
    }))
    points.frustumCulled = false; points.renderOrder = 22; points.userData.first = from - 1.6
    objects.push(points)
  }
  const zone = side => {
    if (!side.length) return null
    const boxes = side.map(line => { const { box } = parts.get(line), m = line.size * .75; return [box.x - box.z / 2 + m, box.x + box.z / 2 - m, line.y - line.size * .5, line.y + line.size * .5] })
    return [Math.min(...boxes.map(b => b[0])), Math.max(...boxes.map(b => b[1])), Math.min(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))]
  }
  // `lines`: the boxes of the card lines; the last message comes out of them. `leave`: when all words go.
  const lines_ = cards.map(line => { const { box } = parts.get(line), m = line.size * .75; return [box.x - box.z / 2 + m, box.x + box.z / 2 - m, line.y - line.size * .45, line.y + line.size * .45] })
  return {
    objects, parts, end: plan_.end, zones: [zone(plan.left), zone(plan.right)], boxes: lines_,
    leave(t) { uLeave.value = t },
    update(t) { for (const object of objects) object.visible = t > (object.userData.first ?? object.material.uniforms.uSpan.value[0]) && t < uLeave.value + 2.2 },
  }
}
