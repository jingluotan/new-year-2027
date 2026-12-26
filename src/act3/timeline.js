// When everything in act 3 happens, in seconds after the black. Pure, so it can be tested without a browser.
// The beat of 'Soar' decides: one beat of the score lasts BEAT seconds.
export const BEAT = 1.1256
export const RISE = 10.5                              // both arms go up, the ring leaves; on a beat
export const BURST = RISE + 6 * BEAT                  // 17.25: the giant firework, on the loudest accent of the score
export const SCORE = 100.22 - BURST                    // the place in soar.mp3 at second 0; from there it plays straight on to its loudest accent

const clamp = x => Math.min(1, Math.max(0, x))
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// 'Soar' fades away after 2:36. Before that the music goes back to a place that sounds the same, on the beat and in a cross-fade:
// 8 bars back from 2:31, then 10 bars back from 2:22, in turn. Found by comparing harmony and colour of every pair of places in the track.
// Both land behind 1:36: before it the track itself is 2 to 3 dB softer, and going back there sounded like a fade.
export const FADE = 4
const JUMPS = [[150.87, 150.87 - 32 * BEAT], [141.87, 141.87 - 40 * BEAT]]
// Stretch n of the endless score: it sounds from second `at` to `until` of the act and begins at place `from` of the track.
export function stretch(n) {
  if (!n) return { at: 0, from: SCORE, until: JUMPS[0][0] - SCORE }
  const long = k => JUMPS[k][0] - JUMPS[1 - k][1], first = JUMPS[0][0] - SCORE, rounds = Math.floor((n - 1) / 2), odd = (n - 1) % 2
  const at = first + rounds * (long(0) + long(1)) + odd * long(1)
  return { at, from: JUMPS[odd][1], until: at + long(1 - odd) }
}
export function stretchAt(t) {
  const { until } = stretch(0)
  if (t < until) return 0
  let n = 1 + 2 * Math.floor((t - until) / (stretch(3).at - stretch(1).at))
  while (stretch(n).until <= t) n++
  return n
}

// How loud the score is: gentle under the sheep, growing from the crouch to the burst, and in the endless show it settles by 2 dB.
// It never sinks in between: any dip of ours sounds like a fault in the music.
export const COMES = 4                                // seconds of the first fade in, out of the silence after act 2
export const level = t => (.38 + .15 * smooth(CUE.crouch, BURST, t)) * (1 - .22 * smooth(40, 80, t))

// Each tier is in its place and lights its lanterns on a half beat, from the island to the star.
export const TIER = [2, 3, 4, 5, 6, 8, 10].map(half => RISE + half * BEAT / 2)
export const GATHER = 1.25                            // the cloud that draws a tier starts this much earlier
export const CUE = {
  form: .15, formed: 2.5, scratch: 2.7, left: 4.75, right: 6.15, middle: 7.75, crouch: 8.75, arms: RISE - .62,
  dark: BURST - .52,
  lamps: 19.3, lampsEnd: 24.4, roll: 19.6, pairs: 25.2, crown: 26.2, title: 28.4, closing: 30.3, words: 31.4,
}
const hops = [[CUE.left, -1], [CUE.right, 1], [CUE.middle, 0]]      // [start of the clip, place it lands on]
export const LAND = .76                               // of the clip `hop`
export const hopX = t => {
  let x = 0
  for (const [start, to] of hops) x += (to - x) * smooth(start + .30, start + LAND, t)
  return x
}
// Before the arms go up it makes itself small.
export const crouch = t => smooth(CUE.crouch, CUE.crouch + .55, t) * (1 - smooth(CUE.arms + .02, CUE.arms + .40, t))
// Metres between the camera and the sheep: close at first, then back step by step until 25 s.
export const distance = t => 5.4 + 2.4 * smooth(7.6, 10, t) + 4.6 * smooth(RISE - .2, 15.6, t) + 2.2 * smooth(16, 19.5, t) + 4.9 * smooth(19, 25, t)
export const eye = t => 1.05 + .55 * smooth(8, 16, t)
// For the grand firework the camera looks up, in the dark before it, and comes back while the lamps light up.
export const lookUp = t => smooth(CUE.dark - 1.5, BURST - .05, t) * (1 - smooth(BURST + 2.9, BURST + 10.9, t))
// The first light in the black: sky and lake wake together.
export const dawn = t => smooth(0, 3, t)
// The gold ring on the water: radius in metres.
export const ring = t => { const s = t - RISE; return s < 0 ? -1 : 1.2 + 34 * s + 16 * s * s }
// How awake the night is: stars and sky, 0 to 1.
export const night = t => dawn(t) * (1 - .72 * smooth(7.9, 9.2, t)) + .72 * smooth(RISE, RISE + 3, t)
export const castleLight = t => 1 - .80 * smooth(CUE.dark - .12, CUE.dark + .08, t) * (1 - smooth(BURST, BURST + .5, t))
// Lamps and lanterns light up one after another, the far ones first. `d`: metres from the camera.
export const lampTime = (d, seed) => CUE.lamps + (CUE.lampsEnd - CUE.lamps) * (1 - Math.min(1, Math.log(d / 8.5) / Math.log(9))) + (seed - .5) * .5

// The end: the words stay a while after the last character, then they leave as dots; out of them the last message gathers. `end`: when all is written.
export const STAY = 5
export const farewell = end => ({ leave: end + STAY, gather: end + STAY + .9, arrive: end + STAY + 4.1 })

// How long the brush needs for each line; a full card never takes longer than six seconds. `end`: the last stroke of the last character.
export function writing(left, right) {
  let at = CUE.words
  const lines = []
  for (const efforts of [left, right]) {
    const total = efforts.reduce((a, b) => a + b, 0), pace = total ? Math.min(.085, 5.6 / total) : 0
    for (const effort of efforts) { const long = Math.max(.35, effort * pace); lines.push([at, long]); at += long + .16 }
    if (total) at += .5
  }
  const last = lines.at(-1)
  return { lines, end: last ? last[0] + last[1] : at }
}
