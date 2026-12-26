// The fireworks that never stop: after the words are written this makes up one firework after the other, for as long as the page is open.
// Pure (no browser), so the tests can watch hours of it. It only remembers what is burning and the last few fireworks: it never grows.
import { HORIZON, W, picture } from './stage.js'

const CAMERA = 130, EYE = 1.6
// How long each kind can be seen, seconds; how often it comes; its size in metres; the size in which it can stay beside the words.
export const KINDS = {
  peony: { seen: 1.7, often: 5, size: [12, 25], least: 3.4 },
  willow: { seen: 3.4, often: 3.2, size: [19, 27], least: 11 },
  ring: { seen: 1.7, often: 2.2, size: [14, 20], least: 8 },
  crackle: { seen: 2.4, often: 2.6, size: [14, 21], least: 6 },
  heart: { seen: 2.6, often: 0, size: [13, 16], least: 8 },       // has its own clock
  distant: { seen: 1.7, often: 0, size: [11, 17], least: 6 },      // small, far behind the castle: they give the sky its depth
}
// Red, gold and warm pink lead; jade and violet are guests.
export const COLORS = { gold: 33, red: 44, rose: 13, pale: 1, jade: 4, violet: 4 }
const PARTNER = { gold: ['red', 'red', 'rose'], red: ['gold', 'gold', 'rose'], rose: ['gold', 'red', 'violet'], pale: ['gold', 'rose'], jade: ['gold', 'pale'], violet: ['rose', 'gold'] }
export const GROW = 7                 // seconds in which the quiet show becomes the full one
export const SALVO = [8, 12]          // seconds between two large salvos

export const LARGE = 135              // from this radius in the picture on, a firework counts as one of those that fill the sky
// Where a firework stands in the picture: middle and radius in the units of the words (2560 wide, horizon as in stage.js).
export function seen({ at: [x, y, z], radius }, kind = 'wide') {
  const k = picture(kind === 'wide' ? 16 / 9 : .5).focal / (CAMERA - z)
  return { x: W / 2 + x * k, y: HORIZON - (y - EYE) * k, r: radius * k }
}
// The roofs of the castle: how high it reaches at this place of the picture (its top is 44 m above the lake, 130 m away).
const roofs = (x, focal) => HORIZON - (44 - Math.abs(x) / focal * CAMERA * .92) * focal / CAMERA
const gap = ({ x, y, r }, [left, right, top, bottom]) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) - r

export function createShow({ start, random, zones = [], kind = 'wide', aspect = 16 / 9, calm = false, loud = start }) {
  // `loud`: until then, while the words are written, only small ones far away; then it grows for GROW seconds to the full show.
  const grown = () => loud > start ? Math.min(1, Math.max(0, (time - loud) / GROW)) : 1
  let time = start, burning = [], recent = [], queue = [], salvo = loud + (loud > start ? GROW : 5) + 2 * random(), afar = start + 1, heart = loud + 11 + 6 * random(), rich = 1
  const between = (a, b) => a + (b - a) * random()
  const pick = (weights, not = []) => {
    const list = Object.entries(weights).filter(([name, weight]) => weight > 0 && !not.includes(name))
    let left = random() * list.reduce((sum, [, weight]) => sum + weight, 0)
    return (list.find(([, weight]) => (left -= weight) < 0) ?? list.at(-1))[0]
  }
  // Of many places the one furthest from the last fireworks; never over a word, never over the edge.
  function place(type, wanted) {
    const { focal, height } = picture(aspect), wide = kind === 'wide', half = Math.min(1250, height * aspect / 2 - 20), roof = wide ? 60 : HORIZON - Math.min(1450, height * .62), { least } = KINDS[type]
    let best = null, score = -Infinity
    for (let i = 0; i < 64; i++) {
      const z = type === 'distant' ? between(-190, -250) : between(-58, -98), k = focal / (CAMERA - z), x = between(-half, half), y = between(roof, HORIZON - (wide ? 330 : 420))
      const room = Math.min(half - Math.abs(x) + 110, y - roof + 150, ...zones.filter(Boolean).map(zone => gap({ x: W / 2 + x, y, r: 0 }, zone) - 26)) / k
      if (room < least) continue
      const radius = Math.min(wanted, room), hidden = (y + radius * k * .35 - roofs(x, focal)) / (radius * k)      // above 0: a good part stands behind the roofs
      if (hidden > .6) continue
      const spot = { x: W / 2 + x, y }
      let value = Math.min(1, radius / wanted) * 1.5 - 1.1 * Math.max(0, hidden) + .35 * random() - .25 * Math.abs(x) / half
      recent.forEach((other, age) => { value -= Math.max(0, 1 - Math.hypot(other.x - spot.x, other.y - spot.y) / 520) * (1.5 - .18 * age) })
      if (value > score) { score = value; best = { at: [x / k, EYE + (HORIZON - y) / k, z], radius, spot, large: type !== 'distant' && radius * k >= LARGE * (kind === 'wide' ? 1 : .7) } }
    }
    return best
  }
  function make(type, birth, big = 1) {
    const [small, large] = KINDS[type].size, found = place(type, between(small, large) * big)
    if (!found) return type === 'peony' || type === 'distant' ? null : make('peony', birth, big)
    const color = type === 'heart' ? pick({ rose: 3, red: 2 }) : type === 'willow' ? pick({ gold: 6, red: 4, rose: 1 }) : pick(COLORS, [recent[0]?.color]), partners = PARTNER[color]
    return { kind: type, birth, ...found, color, second: partners[Math.floor(random() * partners.length)] }
  }
  function add(firework, first = false) {
    if (!firework) return
    if (first) firework.salvo = true
    firework.ends = firework.birth + KINDS[firework.kind].seen
    if (firework.large || calm) burning.push(firework.ends)
    recent.unshift({ ...firework.spot, color: firework.color, kind: firework.kind })
    recent.length = Math.min(recent.length, 7)
    delete firework.spot
    queue.push(firework)
  }
  function plan() {
    burning = burning.filter(end => end > time).sort((a, b) => a - b)
    if (time < loud) { add(make('distant', time)); time = Math.min(loud, time + between(.62, 1.0) * (calm ? 2.4 : 1)); return }
    // Four to six large ones at different ages; the small ones beside the words and far away come on top. A weak device gets fewer.
    const thin = rich < .6, full = grown(), least = calm ? 1 : Math.max(1, Math.round((thin ? 3 : 4) * full)), most = calm ? 2 : Math.max(2, Math.round((thin ? 4 : 6) * full))
    if (!calm && time > salvo) {
      // A salvo: seven to nine large ones all over the sky, close after one another.
      const count = thin ? 5 : 7 + Math.floor(3 * random()), crown = random() < .5, theme = pick({ red: 4, gold: 4, rose: 2 }), other = PARTNER[theme]
      for (let i = 0, large = 0, first = true, small = false; large < count && i < 32; i++) {
        time += small ? .03 : between(.07, .16)      // small ones beside the words come on top, they do not slow it down
        const f = make(crown && i % 3 === 0 ? 'willow' : pick({ peony: 5, ring: 1.2, crackle: 1.8 }), time, 1.05)
        if (f && f.kind !== 'willow') { f.color = i % 2 ? theme : other[0]; f.second = i % 2 ? other[0] : theme }
        small = !f?.large
        if (!small) large++
        add(f, first)
        first &&= !f
      }
      salvo = time + between(...SALVO) - 1
      time += .7
      return
    }
    if (!calm && time > afar) { add(make('distant', time)); afar = time + between(.9, 2) * (thin ? 2 : 1); time += .06; return }
    if (burning.length >= most) {
      // The sky is full: wait until one has burnt out, but not until many go out together, as after a salvo.
      const one = burning[burning.length - most] + .02, free = calm ? one : Math.min(one, burning[burning.length - least] - .4)
      if (free > time) { time = free; return }
    }
    const type = !calm && time > heart ? 'heart' : pick(Object.fromEntries(Object.entries(KINDS).map(([name, { often }]) => [name, often])), recent.slice(0, 1).map(r => r.kind).concat(calm ? ['crackle'] : []))
    if (type === 'heart') heart = time + between(24, 44)
    add(make(type, time))
    // The next one follows after a moment, and always before fewer than `least` are left.
    burning.sort((a, b) => a - b)
    const until = burning.length >= least ? burning[burning.length - least] - .2 : time + .05
    time = Math.max(time + (calm ? .22 : burning.length < least ? .05 : .12), Math.min(time + (calm ? between(1.8, 3) : between(.16, .62)), until))
  }
  return {
    // The next firework. Its birth is the second at which it opens; they come in the order of time.
    // Where the words leave no room for any, it gives a pause of one second instead: then it is time to ask again.
    next() {
      const now = time
      for (let i = 0; i < 24 && !queue.length; i++) plan()
      if (queue.length) return queue.shift()
      time = now + 1
      return { kind: 'pause', birth: time }
    },
    // Words, window or strength have changed.
    set(o) { if (o.zones) zones = o.zones; if (o.kind) kind = o.kind; if (o.aspect) aspect = o.aspect; if (o.rich) rich = o.rich; if (o.loud && time < loud) loud = Math.max(time, o.loud) },
    get size() { return burning.length + recent.length + queue.length },
  }
}
