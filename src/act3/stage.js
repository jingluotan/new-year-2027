// Where everything stands in act 3. Screen positions are given for a 2560x1440 picture, distances in metres from the camera.
import { lampTime } from './timeline.js'

export const W = 2560, H = 1440
export const FAR = 130, EYE = 1.6                 // camera: metres from the castle, metres above the water
export const F = H * FAR / 73                     // 73 m of height at the castle
export const FOOT = .64                           // the castle stands at this height of the picture
export const HORIZON = FOOT * H - F * EYE / FAR   // px; the projection is shifted, the camera never tilts

export const lake = (x, d) => [x, 0, FAR - d]
export const at = (x, y, d) => [(x - W / 2) * d / F, EYE + (HORIZON - y) * d / F, FAR - d]
const moment = home => ({ ...home, when: lampTime(FAR - home.at[2], home.seed) })
const onWater = (x, y) => { const d = EYE * F / (y - HORIZON); return [(x - W / 2) * d / F, 0, FAR - d] }

export const SHEEP = lake(0, 19.5)
// Drifted there by themselves: no rows, no corridor, left and right not mirrored. x, y of the waterline, turn, tilt.
export const LOTUS = [
  [262, 1356, 10, 2], [566, 1226, 48, -3], [92, 1176, 25, 3], [424, 1110, 70, -2], [704, 1066, 5, 2], [206, 1034, 40, -2], [914, 1006, 15, 1],
  [536, 988, 33, 2], [66, 972, 62, 0], [772, 958, 20, 0], [338, 950, 50, 0],
  [2296, 1292, 31, -2], [1914, 1184, 12, 3], [2486, 1122, 57, 2], [2122, 1088, 22, -3], [1742, 1042, 44, 2], [2334, 1022, 8, -1], [1996, 999, 36, 1],
  [1642, 974, 61, 0], [2520, 976, 27, 0], [2188, 953, 5, 0], [1862, 945, 40, 0],
].map(([x, y, turn, tilt], i) => moment({ at: onWater(x, y), turn, tilt, seed: (i * .618) % 1 }))
// Lanterns in the air: x, y of the tip of the tassel, metres away, turn, tilt.
export const LANTERNS = [
  [158, 902, 13.6, 12, 2], [402, 796, 22.5, 40, -3], [292, 884, 40, 5, 2], [520, 716, 47, 25, 1], [566, 872, 64, 50, -2],
  [2292, 884, 16, 33, -2], [2494, 770, 27, 8, 3], [2096, 806, 35, 54, -1], [2172, 890, 53, 20, 2], [2026, 868, 74, 0, -1], [2444, 896, 58, 41, 1],
].map(([x, y, d, turn, tilt], i) => moment({ at: at(x, y, d), turn, tilt, seed: (i * .618 + .3) % 1 }))


// An upright screen has its own picture: at least 1170 x 2200, the castle as wide as the screen, words in the sky above it.
// Its positions use the same units around the same horizon: x from the middle line, y from the horizon (up is negative).
const TALL = { w: 1170, h: 2200, horizon: 1560, zoom: .72 }
const FT = F * TALL.zoom, upWater = (x, y) => { const d = EYE * FT / y; return [x * d / FT, 0, FAR - d] }
const LOTUS_TALL = [
  [-545, 588, 12, 2], [562, 604, 50, -2], [-470, 232, 30, 2], [398, 222, 4, -3], [-318, 158, 44, 1], [540, 166, 20, 2], [-545, 146, 61, -1], [300, 131, 35, 1], [430, 104, 8, 0],
  [-420, 108, 25, 0], [-236, 97, 52, 0], [214, 88, 15, 0], [560, 84, 40, 0], [-560, 80, 3, 0], [-330, 70, 33, 0], [342, 66, 58, 0], [-180, 60, 11, 0], [470, 57, 27, 0], [-480, 55, 47, 0], [240, 52, 5, 0],
].map(([x, y, turn, tilt], i) => moment({ at: upWater(x, y), turn, tilt, seed: (i * .618) % 1 }))
const LANTERNS_TALL = [
  [-500, -240, 17, 12, 2], [-388, -318, 27, 40, -3], [-540, -462, 38, 5, 2], [-296, -412, 50, 25, 1], [-440, -486, 62, 50, -2],
  [452, -292, 19, 33, -2], [548, -205, 31, 8, 3], [345, -402, 34, 54, -1], [536, -448, 45, 20, 2], [424, -492, 58, 0, -1], [262, -436, 72, 41, 1],
].map(([x, y, d, turn, tilt], i) => moment({ at: [x * d / FT, EYE - y * d / FT, FAR - d], turn, tilt, seed: (i * .618 + .3) % 1 }))

// up: how far the camera looks up for the grand firework, and how much more it sees then. grand: its middle and radius in the picture at that moment;
// crown: the ones that open around it, [x from the middle, y, radius].
const CROWN = [[-745, 470, 225], [765, 330, 240], [-1060, 250, 195], [1060, 560, 190], [-735, 262, 235], [1070, 250, 205], [-1080, 590, 175], [755, 540, 225]]
const CROWN_TALL = [[-340, 900, 190], [345, 980, 185], [-380, 190, 165], [385, 230, 170], [-370, 640, 175], [390, 700, 180], [-330, 1130, 150], [300, 1160, 160]]
// salute: the ones that greet the last message, [x from the middle, y of the picture, radius, seconds after it stands].
const SALUTE = [[-830, 330, 225, 0], [830, 330, 225, .06], [-560, 165, 130, .34], [560, 165, 130, .40], [-1080, 560, 150, .62], [1080, 560, 150, .70], [0, 150, 130, .95], [-790, 260, 300, 1.55], [800, 250, 300, 1.7]]
const SALUTE_TALL = [[-290, HORIZON - 1130, 215, 0], [300, HORIZON - 1010, 200, .08], [-60, HORIZON - 1420, 190, .4], [380, HORIZON - 1400, 150, .5], [-430, HORIZON - 860, 95, .7], [440, HORIZON - 830, 90, .8], [0, HORIZON - 1210, 300, 1.6]]
// closer: how much nearer to the camera the sheep stands at the end; narrow: how far fireworks move towards the middle; dense: share of their sparks.
export const STAGES = {
  wide: { sheep: SHEEP, lotus: LOTUS, lanterns: LANTERNS, closer: 0, narrow: 1, dense: 1, quiet: [W / 2, 1290, 680, 200], up: { lift: 175, zoom: .84 }, grand: [0, 452, 425], crown: CROWN, salute: SALUTE },
  upright: { sheep: lake(0, 14.6), lotus: LOTUS_TALL, lanterns: LANTERNS_TALL, closer: 4.9, narrow: .62, dense: .6, quiet: [W / 2, HORIZON + 398, 560, 185], up: { lift: 0, zoom: 1 }, grand: [0, 560, 470], crown: CROWN_TALL, salute: SALUTE_TALL },
}
export const stageFor = aspect => aspect < .8 ? 'upright' : 'wide'
// The picture on this screen: its height in units, the horizon (1 top, -1 bottom) and the focal length in units.
export function picture(aspect) {
  if (stageFor(aspect) === 'wide') return { height: H / Math.min(1, aspect / (W / H)), horizon: 1 - 2 * HORIZON / H, focal: F }      // narrow windows step back instead of cutting the sides
  const height = Math.max(TALL.h, TALL.w / aspect)
  return { height, horizon: 1 - 2 * ((height - TALL.h) / 2 + TALL.horizon) / height, focal: FT }
}
// Where a point of the picture lies on this screen: (x / 1280 - 1) * x, z + (w - y) / 720 * y.
export const placing = aspect => { const { height, horizon } = picture(aspect); return [W / (height * aspect), H / height, horizon, HORIZON] }

// A camera that sees exactly this picture. When it looks up, the horizon sinks by `lift` units; `zoom` below 1 shows more around it.
export function frame(camera, aspect, away = FAR, eye = EYE, side = 0, { lift = 0, zoom = 1 } = {}) {
  const { height, horizon, focal } = picture(aspect)
  camera.fov = 2 * Math.atan(height / 2 / focal / zoom) * 180 / Math.PI
  camera.aspect = aspect
  camera.near = .5; camera.far = 600
  camera.position.set(side, eye, away)
  camera.quaternion.identity()
  camera.updateProjectionMatrix()
  camera.projectionMatrix.elements[9] = -horizon + 2 * lift / height
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
}
