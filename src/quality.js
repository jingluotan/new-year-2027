// Particle budget per device, then a gentle step down if frames still arrive late.
const TIERS = [
  { name: 'high', hero: 66000, road: 190000, pixels: 3.9e6 },
  { name: 'medium', hero: 42000, road: 90000, pixels: 2.2e6 },
  { name: 'low', hero: 24000, road: 34000, pixels: 1.2e6 },
]

export function chooseTier({ mobile, cores = 8, memory = 8 }) {
  if (mobile) return cores >= 8 ? 1 : 2
  return cores >= 8 && memory >= 8 ? 0 : 1
}

export const tier = index => TIERS[index]

export class Governor {
  constructor() { this.scale = 1; this.reset() }

  reset() { this.sum = this.frames = 0 }

  // Judge two seconds at a time. Long gaps are tab switches or loading, not slow drawing.
  frame(ms) {
    if (ms > 250) return this.reset()
    this.sum += ms
    this.frames++
    if (this.sum < 2000) return false
    const average = this.sum / this.frames
    this.reset()
    if (average < 19 || this.scale <= .3) return false
    this.scale = Math.max(.3, this.scale * .8)
    return true
  }
}
