// Which pixels of a drawn word are ink, split into its edge and its body.
export function inkOf(canvas, reach = 4) {
  const { width: w, height: h } = canvas
  const alpha = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const at = (x, y) => alpha[(y * w + x) * 4 + 3], edge = [], body = []
  for (let y = reach; y < h - reach; y++) for (let x = reach; x < w - reach; x++) {
    if (at(x, y) < 128) continue
    (Math.min(at(x - reach, y), at(x + reach, y), at(x, y - reach), at(x, y + reach)) < 128 ? edge : body).push(x, y)
  }
  return { edge, body }
}

// A random place in the ink; the edge gets a larger share, so the shapes stay crisp.
export function pickInk({ edge, body }, random, share = .42) {
  const rim = !body.length || (edge.length > 0 && random() < share), from = rim ? edge : body
  const pick = Math.floor(random() * from.length / 2) * 2
  return [from[pick] + random(), from[pick + 1] + random(), rim]
}

// One line of Chinese text. Positions in ems: x from the middle of the line, y from the middle of the glyphs.
export function lineInk(text, weight = 400) {
  const em = 260, canvas = document.createElement('canvas')
  canvas.width = Math.ceil(em * (text.length + .5)); canvas.height = Math.ceil(em * 1.4)
  const ink = canvas.getContext('2d', { willReadFrequently: true })
  ink.font = `${weight} ${em}px "Noto Serif SC"`
  ink.textBaseline = 'alphabetic'
  const left = (canvas.width - em * text.length) / 2
  // Set glyph by glyph on the em grid, so 结束 stays exactly where it is when ？ joins it.
  ;[...text].forEach((glyph, i) => ink.fillText(glyph, left + i * em, em * 1.08))
  const found = inkOf(canvas, 3)
  return random => { const [x, y, rim] = pickInk(found, random); return [(x - canvas.width / 2) / em, (em * .70 - y) / em, rim] }
}
