// When things happen in act 2, in seconds. Pure, so it can be tested without a browser.
const clamp = x => Math.min(1, Math.max(0, x))
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// After the click on the arrow.
// LEAP: it jumps. MOUTH: it is inside the tunnel. CONTACT: it reaches the light at the far end and becomes light itself.
export const RUN = 1.6, LEAP = 6.0, MOUTH = 6.75, CONTACT = 9.35
export const AHEAD = 37                         // metres between the horse and the mouth when the arrow is clicked
export const FLIGHT = 1.9                       // how long the heart of a light remains visible
export const JOIN = .94                        // seconds in flight before it joins the near turn
export const ARROW = .48                        // the chevrons lift off between the third and fourth lights
const APART = .16

// After the horse has become light.
export const CUE = {
  gather: 4.4, end: 5.4,       // 结束
  ask: 5.9,                    // 结束？ half a second later, or viewers think it is over
  turn: 7.3, line: 8.5,        // 不，这只是新的开始
  warm: 8.9, gold: 10.4,       // silver-blue to warm gold
  hush: 8.1,                   // the music begins to fade; it is gone when the picture is black
  leave: 12.3, dark: 13.6, act3: 14.3,
}

// Seconds since light `i` left its place; negative while it is still there.
export const sinceLeft = (i, t) => t - .15 - i * APART

// The last of the dust catches up with the leading lights before takeoff.
export function winding(t) {
  const close = smooth(3.8, LEAP, t)
  return { close, roll: smooth(3.15, LEAP - .15, t), travel: t + 1.55 * close, helix: 1 - smooth(3.1, LEAP - .2, t) }
}

// Cubic travel from rest at the click to the existing tunnel entry speed.
// The moving road still carries the gallop while the horse pulls ahead.
const ENTRY = 2.2 * AHEAD / (MOUTH - RUN)
export function dash(t) {
  const u = clamp(t / MOUTH)
  const along = u * u * (1 - (ENTRY * MOUTH / AHEAD - 2) * (1 - u))
  return { along, pace: 1 + .85 * smooth(0, 2.6, t) + .3 * smooth(MOUTH, CONTACT, t), treadmill: 1 - smooth(RUN, MOUTH - 1.2, t) }
}

// Metres behind the mouth. It enters with the speed it has; from there the tunnel gets faster, or calmer for those who
// have asked their device for less motion.
const GAIN = 5.2, CALM = -1.05
export function deep(t, reduced = false) {
  const s = Math.max(0, t - MOUTH)
  return ENTRY * s + (reduced ? CALM : GAIN / 2.4) * s ** (reduced ? 2 : 2.4)
}
export const speedAt = (t, reduced) => t < MOUTH ? 0 : (deep(t + .01, reduced) - deep(t, reduced)) / .01

// Metres per second after the burst: the run-out, until everything floats.
const RUN_OUT = 1.5
export const rush = (T, from) => from * (1 - smooth(0, RUN_OUT, T)) ** 2
// Integral of (1 - smoothstep)^2 over the whole run-out.
export const rushDistance = from => from * RUN_OUT * 13 / 35
