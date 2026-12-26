// In which order the ink of a line is laid down. Every pixel of a brush glyph belongs to the nearest stroke of the
// character (stroke middles from Make Me a Hanzi) and gets the moment at which the brush passes it.
import { fetchFile } from '../fetch.js'
import { breathe } from './gather.js'

// Only the characters of `text` are read: the whole file would hold up a frame.
export async function loadStrokes(url, text) {
  let bytes = await fetchFile(url)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  await breathe()
  const all = new TextDecoder().decode(bytes)
  await breathe()
  return pick(all, text)
}
export function pick(all, text) {
  const found = {}
  for (const char of new Set(text)) {
    const at = all.indexOf(`"${char}":[`, all.indexOf('"medians"')), end = all.indexOf(']]]', at)
    if (/\p{Script=Han}/u.test(char) && at >= 0) found[char] = JSON.parse(all.slice(at + char.length + 3, end + 3))
  }
  return found
}

const LIFT = .16       // time between two strokes, in heights of a character

// Strokes of one character, moved onto the ink box of the real glyph: segments with the time at both ends.
export function plan(medians, box) {
  const all = medians.flat(), xs = all.map(p => p[0]), ys = all.map(p => -p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], size = Math.max(box.w, box.h)
  const inset = size * .045, fit = (v, a, b, from, long) => b - a < 60 ? from + long / 2 : from + inset + (v - a) / (b - a) * Math.max(1, long - inset * 2)
  const segments = []
  let time = 0
  for (const stroke of medians) {
    const points = stroke.map(([x, y]) => [fit(x, x0, x1, box.x, box.w), fit(-y, y0, y1, box.y, box.h)])
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i], long = Math.hypot(bx - ax, by - ay) / size
      segments.push([ax, ay, bx - ax, by - ay, time, time += long])
    }
    time += LIFT
  }
  return { segments, time }
}

// `glyphs`: [{ char, x, w }] in canvas pixels. Returns one moment (0..1) per pixel and how long the line takes, in character heights.
export async function writingOrder(canvas, glyphs, strokes) {
  const { width, height } = canvas, alpha = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data
  await breathe()
  const moment = new Float32Array(width * height).fill(-1), done = []
  let clock = 0
  for (const { char, x, w } of glyphs) {
    await breathe()
    let left = width, right = 0, top = height, low = 0
    const from = Math.max(0, Math.floor(x)), to = Math.min(width, Math.ceil(x + w))
    for (let py = 0; py < height; py++) for (let px = from; px < to; px++) if (alpha[(py * width + px) * 4 + 3] > 40) { left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); low = Math.max(low, py) }
    if (right < left) { clock += .1; continue }
    const box = { x: left, y: top, w: right - left + 1, h: low - top + 1 }, medians = strokes?.[char]
    if (medians) {
      const { segments, time } = plan(medians, box)
      for (let py = top; py <= low; py++) { await breathe(); for (let px = left; px <= right; px++) {
        const at = py * width + px
        if (alpha[at * 4 + 3] < 3) continue
        let best = Infinity, when = 0
        for (const [ax, ay, dx, dy, t0, t1] of segments) {
          const u = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy + 1e-6))), d = (px - ax - u * dx) ** 2 + (py - ay - u * dy) ** 2
          if (d < best) { best = d; when = t0 + (t1 - t0) * u }
        }
        moment[at] = clock + when
      } }
      clock += time
    } else {                                    // letters and marks: along the pen, a little slanted
      const long = box.w / Math.max(1, height) * 2.2
      for (let py = top; py <= low; py++) for (let px = left; px <= right; px++) if (alpha[(py * width + px) * 4 + 3] >= 3) moment[py * width + px] = clock + ((px - left) / box.w * .9 + (py - top) / box.h * .1) * long
      clock += long + .10
    }
    done.push(clock)
  }
  await breathe()
  const total = Math.max(clock, 1e-3), bytes = new Uint8Array(width * height)
  // Pixels without ink take the moment of their neighbours, so that the soft edge of a stroke does not flicker.
  const far = new Uint16Array(width * height).fill(60000), near = (i, j) => { if (far[j] + 1 < far[i]) { far[i] = far[j] + 1; moment[i] = moment[j] } }
  for (let i = 0; i < moment.length; i++) if (moment[i] >= 0) far[i] = 0
  for (let y = 1; y < height; y++) { if (!(y & 15)) await breathe(); for (let x = 1; x < width; x++) { const i = y * width + x; near(i, i - 1); near(i, i - width) } }
  for (let y = height - 2; y >= 0; y--) { if (!(y & 15)) await breathe(); for (let x = width - 2; x >= 0; x--) { const i = y * width + x; near(i, i + 1); near(i, i + width) } }
  await breathe()
  for (let i = 0; i < moment.length; i++) bytes[i] = Math.round(moment[i] / total * 255)
  return { bytes, effort: total }
}
