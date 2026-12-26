// Every light hangs in the same space as the road: we choose where it appears on the screen,
// and the road below or beside it says how far away it is. Its size then follows from that.
// The approved places are the start; for the window at hand they are then moved just as far as needed,
// so that no light, glow or note touches the road, the horse, the buttons or another note.
import { randomSource } from './random.js'
import { Vector3 } from 'three'

const EYE = 1.95, GROUND = .4      // lights beside the road float this high over its level
const FAR = 38, NEAR = 5
export const OUTLINE = 1.9         // metres from the middle of the road to where its strands and dense dust end
const GLOW = .30, BLANK = .12      // metres from the middle of a light to the end of its glow and dust
const GAP = 8

// What the camera sees of the road. `edges(left, right)`: its highest and lowest row between two columns, in pixels.
export function roadView(path, camera, width, height) {
  const columns = [], p = new Vector3(), t = new Vector3(), top = new Float64Array(161).fill(Infinity), bottom = new Float64Array(161).fill(-Infinity)
  const last = [], cell = x => Math.round(x * 160)
  for (let i = 0; i <= 1200; i++) {
    path.curve.getPointAt(i / 1200, p)
    path.curve.getTangentAt(i / 1200, t)
    const depth = camera.position.z - p.z, middle = p.clone()
    if (depth < 2) continue
    if (i % 3 === 0) { p.project(camera); columns.push({ x: (p.x + 1) / 2, y: (1 - p.y) / 2, depth }) }
    // Lanes across the whole width, so that the far end is closed too.
    ;[-1, -.5, 0, .5, 1].forEach((side, k) => {
      const q = new Vector3(middle.x - t.z * OUTLINE * side, side < 0 ? .16 : 0, middle.z + t.x * OUTLINE * side)
      if (camera.position.z - q.z < 1) { last[k] = null; return }
      q.project(camera)
      const x = (q.x + 1) / 2, y = (1 - q.y) / 2 * height, from = last[k] ?? [x, y]
      // Fill every column between two samples, so the outline has no holes.
      const steps = Math.max(1, Math.ceil(Math.abs(x - from[0]) * 320))
      for (let s = 0; s <= steps; s++) {
        const c = cell(from[0] + (x - from[0]) * s / steps), row = from[1] + (y - from[1]) * s / steps
        if (c >= 0 && c <= 160) { top[c] = Math.min(top[c], row); bottom[c] = Math.max(bottom[c], row) }
      }
      last[k] = [x, y]
    })
  }
  const row = y => {               // distance of the level just over the ground at this height of the screen
    const ray = new Vector3(0, 1 - 2 * y, .5).unproject(camera).sub(camera.position)
    return ray.y < 0 ? (EYE - GROUND) / -ray.y * -ray.z : Infinity
  }
  const corner = (x, y) => { p.set(x, y, path.horse.z).project(camera); return [(p.x + 1) / 2 * width, (1 - p.y) / 2 * height] }
  const [left, over] = corner(path.horse.x - 1.85, 2.6), [right, under] = corner(path.horse.x + 1.2, -.2)      // measured over a whole stride, with some air
  return {
    width, height, floor: width < 600 ? height - 100 : height * .915, row,      // the hint text begins under the floor
    scale: height * camera.projectionMatrix.elements[5] / 2,
    horse: { left, top: over, right, bottom: under },
    at: x => columns.reduce((best, column) => Math.abs(column.x - x) < Math.abs(best.x - x) ? column : best),
    edges(from, to) {
      let high = Infinity, low = -Infinity
      for (let c = Math.max(0, Math.floor(from / width * 160)); c <= Math.min(160, Math.ceil(to / width * 160)); c++) { high = Math.min(high, top[c]); low = Math.max(low, bottom[c]) }
      return [high, low]
    },
  }
}

const LEAST = 12                   // px: no note and no date is ever smaller
// At 1440 px: 24 px right in front of us, 14 px at the far end. Long notes, and more than six, are a little smaller.
export function noteSize(width, depth, characters = 0, count = 6) {
  const fit = Math.min(1, 13 / Math.max(1, characters))
  const size = width < 600 ? (count > 6 ? 13 : Math.min(16, 13.4 + 20 / depth)) : Math.max(14, Math.min(count > 6 ? 21 : 25, 11.2 + 100 / depth) * (.5 * width / 100 + 8.9) / 16.1)
  return Math.max(LEAST, size * fit)
}

const square = (x, y, r) => ({ left: x - r, right: x + r, top: y - r, bottom: y + r })
// What a light covers in pixels: its glow, and for an event the note under it.
export function boxes(point, view) {
  const x = point.x * view.width, y = point.y * view.height
  if (!point.size) return [square(x, y, Math.max(9, BLANK * view.scale / point.depth))]
  const w = point.characters * point.size * 1.05 + 4
  const left = x - w / 2 + (point.shift ?? 0)
  return [square(x, y, GLOW * view.scale / point.depth), { left, right: left + w, top: y + point.drop, bottom: y + point.drop + 2.9 * point.size }]
}

const WIDE = [[0, .475, .275], [0, .640, .115], [1, .660, .750], [0, .725, .285], [1, .880, .600], [0, .838, .135]]
const TALL = [[0, .28, .275], [0, .72, .160], [1, .72, .715], [0, .28, .050], [1, .50, .835], [0, .72, .385]]
const WIDE_MANY = [
  [0, .525, .219, 1.12], [0, .367, .047, .71], [1, .872, .609], [0, .591, .378, 1.16], [1, .875, .777],
  [0, .907, .182, .72], [0, .731, .216, .83], [1, .632, .759], [0, .653, .052, 1.11], [0, .127, .126, 1.11],
]
const TALL_MANY = [
  [0, .253, .330, .8], [0, .727, .214, .8], [1, .735, .685], [0, .274, .127, .6], [1, .285, .809],
  [0, .251, .225, .5], [0, .271, .032, .9], [1, .748, .775], [0, .731, .105, 1], [0, .706, .314, .6],
]

// `near` below 1 lets a light hover closer to us than the road under it.
function place([below, x, y, near = 1], view) {
  const depth = below ? view.row(y) : view.at(x).depth * near
  return { below, x, y, depth: Math.min(FAR, Math.max(view.width < 600 ? 8 : NEAR, depth)) }
}

const meet = (a, b, gap) => Math.min(a.right - b.left, b.right - a.left, a.bottom - b.top, b.bottom - a.top) + gap
// How many pixels a light is inside something it must not touch; 0 is a good place.
function trouble(point, rects, view) {
  const { width, height } = view, buttons = { left: width - 200, right: width, top: 0, bottom: 72 }
  let sum = 0
  for (const rect of rects) {
    const [high, low] = view.edges(rect.left, rect.right)
    sum += Math.max(0, point.below ? low + GAP - rect.top : rect.bottom + GAP - high)
    sum += Math.max(0, 6 - rect.left) + Math.max(0, rect.right - width + 6) + Math.max(0, 4 - rect.top) + Math.max(0, rect.bottom - view.floor)
    sum += Math.max(0, meet(rect, view.horse, GAP)) + Math.max(0, meet(rect, buttons, 0))
  }
  return sum
}
const heart = ({ left, right, top, bottom }) => { const r = (right - left) * .2; return square((left + right) / 2, (top + bottom) / 2, r) }
// Do two lights with their notes meet? `alone`: only one note is shown at a time, so it only has to spare the hearts of the others.
export function clash(a, b, alone, gap = 2) {
  let sum = 0
  a.forEach((p, i) => b.forEach((q, j) => {
    if (alone && i && j) return
    sum += Math.max(0, alone && i !== j ? meet(i ? p : heart(p), j ? q : heart(q), gap) : meet(p, q, gap))
  }))
  return sum
}

// One to ten events. `lengths`: characters of each note.
// Where all the notes do not fit, the points come back with `alone`: only one note is shown at a time, so notes may
// share a place, but none ever covers another light.
export function placeEvents(lengths, view) {
  const count = lengths.length, wide = view.width / view.height >= 1.2
  const slots = (count > 6 ? wide ? WIDE_MANY : TALL_MANY : wide ? WIDE : TALL).slice(0, count)
  let result
  // A second start when the first got stuck; in small windows the notes shrink a little before they take turns.
  const together = Math.min(view.width, view.height) >= 600 ? [1, 1, 1, .92, .92, .84, .84] : count > 6 ? [1, 1] : [1, 1, .9]
  for (const [start, shrink, alone] of [...together.map((shrink, i) => [i, shrink, false]), ...[0, 1, 2, 3, 4].map(i => [i, 1, true])]) {
    const make = (slot, i) => {
      const point = place(slot, view)
      point.characters = lengths[i]
      point.size = noteSize(view.width, point.depth, lengths[i], count) * shrink
      point.size = Math.max(LEAST, point.size)
      point.alone = alone
      // A note on its own may slide sideways to stay in the window.
      const half = point.characters * point.size * .525 + 9, x = point.x * view.width
      if (alone) point.shift = Math.max(0, half - x) + Math.min(0, view.width - half - x)
      point.drop = Math.max(20, .15 * view.scale / point.depth)
      return { slot, point, rects: boxes(point, view) }
    }
    const cost = (item, i, all) => {
      let hard = trouble(item.point, item.rects, view), soft = 0
      all.forEach((other, j) => {
        if (j === i) return
        hard += clash(item.rects, other.rects, alone)
        if (Math.abs(i - j) === 1) soft += 80 * Math.max(0, 1.22 - Math.max(item.point.depth / other.point.depth, other.point.depth / item.point.depth))
      })
      return [hard, soft + 30 * Math.hypot(item.slot[1] - slots[i][1], item.slot[2] - slots[i][2])]
    }
    const all = slots.map(make), random = randomSource(31 + count + 100 * start)
    const wrong = () => all.reduce((sum, item, i) => sum + cost(item, i, all)[0], 0)
    let calm = 0
    for (let step = 0; step < 9000 && calm < 400; step++) {
      const i = Math.floor(random() * count), [hard, soft] = cost(all[i], i, all)
      if (!hard && soft < 8) { calm++; continue }
      const reach = random() < .1 ? .5 : .09, [side, x, y, near = 1] = all[i].slot
      // A light that finds no room may change to the other side of the road.
      const other = hard && random() < .06, below = other ? 1 - side : side
      const next = make([below, Math.min(.98, Math.max(.02, x + (random() - .5) * reach)), Math.min(.9, Math.max(.01, (other ? below ? .75 : .25 : y) + (random() - .5) * reach)),
        below ? 1 : Math.min(1.25, Math.max(.4, near + (random() - .5) * .3))], i)
      const [newHard, newSoft] = cost(next, i, all), heat = 14 * Math.max(0, 1 - step / 6000)
      if (newHard + newSoft < hard + soft + heat * random() * random()) { all[i] = next; calm = 0 }
    }
    result = all.map(item => item.point)
    if (!wrong()) break
  }
  return result
}

// Thin arcs that join the memories in the order of time, like a star chart: above the road and below it, each light with the next one on its
// side. An arc is drawn only where a whole, gentle one fits, clear of the road, the notes, the other lights, the horse and the other arcs.
// Gives { from, to, line }: the numbers of the two lights and a row of { x, y, depth }, place in the window and metres.
export function starChart(events, view) {
  const { width, height } = view, rects = events.map(event => boxes(event, view)), buttons = { left: width - 200, right: width, top: 0, bottom: 72 }
  const outside = (x, y, { left, right, top, bottom }) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))
  const road = (x, y) => { const [high, low] = view.edges(x - 10, x + 10); return high > low ? Infinity : Math.max(high - y, y - low, 0) }
  const across = (a, b, c, d) => { const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 }
  const crosses = (one, two) => one.some((p, i) => i && two.some((q, k) => k && across(one[i - 1], p, two[k - 1], q)))
  const arcs = [], radius = i => (rects[i][0].right - rects[i][0].left) / 2 + 5
  events.forEach((from, i) => {
    const j = events.findIndex((_, k) => k > i && events[k].below === events[i].below)
    if (j < 0) return
    const to = events[j], ax = from.x * width, ay = from.y * height, bx = to.x * width, by = to.y * height
    for (const bow of [.12, -.12, .2, -.2, .3, -.3, .05, -.05, .4, -.4]) {
      const cx = (ax + bx) / 2 - (by - ay) * bow * 2, cy = (ay + by) / 2 + (bx - ax) * bow * 2, line = []
      let clear = true
      for (let k = 0; k <= 160 && clear; k++) {
        const s = k / 160, x = ax * (1 - s) ** 2 + 2 * cx * s * (1 - s) + bx * s * s, y = ay * (1 - s) ** 2 + 2 * cy * s * (1 - s) + by * s * s
        if (Math.hypot(x - ax, y - ay) < radius(i) || Math.hypot(x - bx, y - by) < radius(j)) continue      // it begins and ends at the rings
        clear = Math.min(...rects.map(([, note]) => outside(x, y, note)), ...rects.map(([glow], k) => k === i || k === j ? Infinity : outside(x, y, glow)), outside(x, y, view.horse), outside(x, y, buttons), x, y, width - x, view.floor - y, road(x, y)) >= GAP
        line.push({ x: x / width, y: y / height, depth: 1 / ((1 - s) / from.depth + s / to.depth) })
      }
      if (!clear || line.length < 12 || arcs.some(other => crosses(line, other.line))) continue
      arcs.push({ from: i, to: j, line })
      return
    }
  })
  return arcs
}

export function placeBlanks(count, events, view) {
  const random = randomSource(2027), placed = [], taken = events.map(event => boxes(event, view)), { width, height } = view
  for (let i = 0; i < count; i++) {
    let best, clearance = -Infinity
    for (let attempt = 0; attempt < 160; attempt++) {
      const below = i % 3 === 1, x = .03 + .94 * random()
      const point = place([below, x, below ? .5 + .4 * random() : .03 + .5 * random(), .72 + .5 * random()], view), rects = boxes(point, view)
      // Never on anything; otherwise as far as possible from the others.
      const wrong = trouble(point, rects, view) + taken.reduce((sum, rect) => sum + clash(rects, rect), 0)
      const clear = Math.min(...events.map(event => Math.hypot((event.x - x) * width * .6, (event.y + .03 - point.y) * height)), ...placed.map(other => Math.hypot((other.x - x) * width, (other.y - point.y) * height)), width)
      const score = wrong ? -1e4 - wrong : clear
      if (score > clearance) { best = point; clearance = score }
    }
    if (clearance <= -1e4) best.hidden = true     // no room for it in this window
    placed.push(best)
    taken.push(boxes(best, view))
  }
  return placed
}
