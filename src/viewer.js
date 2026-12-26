// A photo opens as a projection: thin beams from its light set four corner marks, then a scan line of particles draws the photo from top
// to bottom. After that only the photo is left, untouched. It goes back the same way.
import { PhotoFlight, photoFrame, photoSize } from './photo-flight.js'
import { randomSource } from './random.js'
import { formatDate } from './story.js'

const SPARKS = 340, ROWS = 48, COLUMNS = 64

export function createViewer(root, reduced) {
  const flight = new PhotoFlight(reduced), $ = name => root.querySelector(name)
  const print = $('figure'), crop = $('.crop'), shade = $('.shade'), caption = $('.caption'), image = $('img')
  const marks = document.createElement('div'), air = document.createElement('canvas'), ink = air.getContext('2d'), random = randomSource(5)
  marks.className = 'marks'
  marks.innerHTML = '<i></i><i></i><i></i><i></i>'
  air.className = 'air'
  root.append(marks, air)
  const seeds = Array.from({ length: SPARKS }, () => [random(), random(), random(), random()])
  let anchor, size, colors = null, lean = { x: 0, y: 0 }

  function layout() {
    size = photoSize(innerWidth, innerHeight, image.naturalWidth / image.naturalHeight)
    print.style.width = size.width + 'px'
    print.style.height = size.height + 'px'
    print.style.left = size.x - size.width / 2 + 'px'
    print.style.top = size.y - size.height / 2 + 'px'
    caption.style.left = size.x + 'px'
    caption.style.top = size.y + size.height / 2 + 22 + 'px'
    const sharp = Math.min(1.5, devicePixelRatio)
    air.width = innerWidth * sharp; air.height = innerHeight * sharp
    ink.setTransform(sharp, 0, 0, sharp, 0, 0)
  }
  // The sparks have the colours of the photo where they land.
  function sample() {
    const small = document.createElement('canvas'), pen = small.getContext('2d', { willReadFrequently: true })
    small.width = COLUMNS; small.height = ROWS
    pen.drawImage(image, 0, 0, COLUMNS, ROWS)
    colors = pen.getImageData(0, 0, COLUMNS, ROWS).data
  }
  function tilt() {
    const turn = `perspective(1400px) rotateX(${(-lean.y * 2.6).toFixed(3)}deg) rotateY(${(lean.x * 3.4).toFixed(3)}deg)`
    print.style.transform = turn
    return turn
  }
  function paint(state) {
    const f = photoFrame(state, size), { scan, frame } = f, busy = state.amount > 0 && state.amount < 1
    // The marks stand a little in front of the photo and move further when the pointer moves.
    marks.style.width = f.width + 14 + 'px'
    marks.style.height = f.height + 14 + 'px'
    marks.style.transform = `translate3d(${f.x - f.width / 2 - 7 + lean.x * 9}px,${f.y - f.height / 2 - 7 + lean.y * 7}px,0) ${tilt()}`
    marks.style.opacity = Math.min(1, frame * 3)
    crop.style.clipPath = scan < 1 ? `inset(0 0 ${(100 - scan * 100).toFixed(2)}% 0)` : ''
    shade.style.opacity = Math.min(1, state.amount * 1.6)
    ink.clearRect(0, 0, innerWidth, innerHeight)
    air.hidden = !busy
    if (busy) project(state, f)
  }
  function project({ orb, amount }, { x, y, width, height, frame, scan }) {
    const left = x - width / 2, top = y - height / 2, line = top + height * scan, beam = frame * (1 - scan) ** .7
    ink.globalCompositeOperation = 'lighter'
    // Beams from the light to the line it draws.
    ink.lineWidth = 1
    for (const [cx, cy] of [[left, line], [left + width, line], [left + width * .5, line]]) {
      const run = ink.createLinearGradient(orb.x, orb.y, cx, cy)
      run.addColorStop(0, `rgba(190,215,255,${.55 * beam})`); run.addColorStop(1, `rgba(150,195,255,${.10 * beam})`)
      ink.strokeStyle = run
      ink.beginPath(); ink.moveTo(orb.x, orb.y); ink.lineTo(cx, cy); ink.stroke()
    }
    if (scan <= 0 || scan >= 1) return
    const fade = Math.min(1, scan * 12, (1 - scan) * 12), glow = ink.createLinearGradient(0, line - 40, 0, line + 5)
    glow.addColorStop(0, 'rgba(120,175,255,0)'); glow.addColorStop(.88, `rgba(150,200,255,${.20 * fade})`); glow.addColorStop(1, 'rgba(150,200,255,0)')
    ink.fillStyle = glow
    ink.fillRect(left, line - 40, width, 45)
    ink.fillStyle = `rgba(225,238,255,${.9 * fade})`
    ink.fillRect(left - 5, line - .6, width + 10, 1.2)
    // Particles fall out of the dark onto the line, in the colours they are going to be.
    const row = Math.min(ROWS - 1, Math.floor(scan * ROWS))
    seeds.forEach(([a, b, c, d], i) => {
      const age = (amount * (3 + 2 * d) + b) % 1, px = left + width * a, py = line + (1 - age) ** 1.6 * height * (.05 + .22 * c) + 1, k = (row * COLUMNS + Math.floor(a * COLUMNS)) * 4, dot = .7 + 1.5 * d * d
      ink.fillStyle = `rgba(${colors[k] * .6 + 100},${colors[k + 1] * .6 + 102},${colors[k + 2] * .6 + 104},${(.15 + .85 * age) * fade})`
      ink.beginPath(); ink.arc(px + Math.sin(i + age * 5) * 6 * (1 - age), py, dot, 0, 7); ink.fill()
    })
  }
  return {
    get open() { return !root.hidden },
    get centre() { return size.x },
    get busy() { return flight.phase === 'opening' || flight.phase === 'closing' },
    // `from` returns where the light is on screen right now.
    async show(event, url, from) {
      image.src = url
      let patience
      await Promise.race([image.decode(), new Promise((_, stop) => { patience = setTimeout(stop, 30000) })]).finally(() => clearTimeout(patience))
      image.alt = event.note
      $('time').textContent = formatDate(event.date)
      $('p').textContent = event.note
      anchor = from
      root.hidden = false
      layout()
      if (!reduced) sample()
      const now = performance.now()
      flight.open(anchor(), now)
      paint(flight.sample(now, anchor()))
      root.dataset.flight = flight.phase  // With reduced motion the first sample is already open.
    },
    close() {
      flight.close(performance.now())
      root.dataset.flight = flight.phase
    },
    // Where the pointer is, -.5 to .5 from the middle: the open photo leans towards it, very slightly.
    look(x, y) { if (!root.hidden && !reduced && (Math.abs(x - lean.x) > .001 || Math.abs(y - lean.y) > .001)) { lean = { x, y }; if (flight.phase === 'open') paint({ orb: anchor(), amount: 1 }) } },
    // Returns true on the frame the photo has arrived back at its light.
    frame(now) {
      if (root.hidden || flight.phase === 'open') return false
      const sample = flight.sample(now, anchor())
      root.dataset.flight = flight.phase
      paint(sample)
      if (flight.phase !== 'closed') return false
      root.hidden = true
      return true
    },
    resize() {
      if (root.hidden) return
      layout()
      if (flight.phase === 'open') paint({ orb: anchor(), amount: 1 })
    },
  }
}
