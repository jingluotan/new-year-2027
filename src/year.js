// The figures of the film: points inside a year and its outline. The numerals are Playfair Display Italic with its tall lining figures.
// Canvas text cannot switch on that font feature, so the word is drawn through an SVG.
import { fetchFile } from './fetch.js'
import { inkOf, pickInk } from './ink.js'
import { even, outline } from './outline.js'
import { randomSource } from './random.js'

export const NUMERALS = 'fonts/numerals.woff2'
export const WIDE = 5.2, TALL = 1.9       // metres of the year: it is as wide as this, and never taller

// The year on a canvas, cut to its ink with a margin of `pad` pixels. `size`: height of the letters in pixels. `rest`: called again and again, so that the work can be done in small bites.
export async function figures(text, fontUrl, size = 640, pad = 12, rest = () => {}) {
  const bytes = await fetchFile(fontUrl)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  const w = Math.ceil(size * (.75 * text.length + .5)), h = Math.ceil(size * 1.4)
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <style>@font-face{font-family:Year;src:url(data:font/woff2;base64,${btoa(raw)})}
    text{font:400 ${size}px Year;font-feature-settings:"lnum"}</style>
    <text x="${w / 2}" y="${size}" text-anchor="middle">${text}</text></svg>`)
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ink = canvas.getContext('2d', { willReadFrequently: true })
  ink.drawImage(image, 0, 0)
  await new Promise(done => setTimeout(done, 60))   // the embedded font may arrive one frame late
  ink.clearRect(0, 0, w, h)
  ink.drawImage(image, 0, 0)
  const alpha = ink.getImageData(0, 0, w, h).data
  let [left, right, top, low] = [w, 0, h, 0]
  await rest()
  for (let y = 0; y < h; y++) {
    if (!(y & 31)) await rest()
    for (let x = 0; x < w; x++) if (alpha[(y * w + x) * 4 + 3] > 60) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); low = y }
  }
  const cut = document.createElement('canvas')
  cut.width = right - left + 1 + pad * 2; cut.height = low - top + 1 + pad * 2
  cut.getContext('2d', { willReadFrequently: true }).drawImage(canvas, pad - left, pad - top)
  return cut
}

export async function yearPoints(text, count, fontUrl) {
  const canvas = await figures(text, fontUrl), { width: w, height: h } = canvas, metre = Math.min(WIDE / w, TALL / h)
  const found = inkOf(canvas)
  const random = randomSource(2026), out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const [x, y, rim] = pickInk(found, random)
    // A little thickness gives the figures a body when the camera moves.
    out[i * 3] = (x - w / 2) * metre
    out[i * 3 + 1] = (h / 2 - y) * metre
    out[i * 3 + 2] = (random() - .5) * (rim ? .3 : .22)
  }
  // The outline of the figures, for the hologram: every third pixel is fine enough.
  const step = 3, gw = Math.floor(w / step), gh = Math.floor(h / step), alpha = canvas.getContext('2d').getImageData(0, 0, w, h).data, value = new Float32Array(gw * gh)
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let sum = 0; for (let k = 0; k < 9; k++) sum += alpha[((y * step + Math.floor(k / 3)) * w + x * step + k % 3) * 4 + 3]; value[y * gw + x] = sum / 2295 }
  const scale = step * metre, contour = outline(value, gw, gh).map(loop => even(loop.map(([x, y]) => [(x + .33 - gw / 2) * scale, (gh / 2 - y - .33) * scale]), .022))
  return { points: out, contour }
}
