// How a sound comes and goes: in equal steps for the ear (dB), and the last bit softly into silence. `x`: how far it is, 0 to 1. Pure.
const DEPTH = 24, LAST = .1                           // dB; deeper, and the pause between two pieces would seem seconds long
export const falling = x => { const end = Math.min(1, Math.max(0, (1 - x) / LAST)); return 10 ** (-DEPTH / 20 * Math.max(0, x)) * end * end * (3 - 2 * end) }
export const rising = x => falling(1 - Math.min(1, x))
