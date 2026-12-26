// When things happen in act 1, in seconds. Pure, so it can be tested without a browser.
import { randomSource } from './random.js'

export const ARC = 2.5        // from the moment the year leaves until the last particle has reached the horse
// The opening, in seconds on its own clock (Dawn): black, one point of light, and out of it the question, which is the title of the film. It stays until the click.
export const BLACK = .8       // so long the screen is truly black
export const POINT = BLACK    // the point of light wakes
export const BORN = POINT + .85                // it has breathed once; the first particles leave it
export const SPREAD = 1, TRAVEL = 1.05         // the last one leaves so much later; so long each is on its way
export const STANDS = BORN + SPREAD + TRAVEL   // the words are finished; from now on they breathe
export const CLEAR = STANDS + .3               // the buttons and the music credit
export const HASTE = 1.1      // a click before the words stand finishes them in this time
// After the click, on a clock of its own: the words break up and gather as the year, it stands a moment, then it leaves for the horse by itself.
export const TURN = 1.8, HOLD = 1.6
const FIRST = ARC + .05       // the first star wakes as soon as the horse runs
export const WAKE = .8        // seconds from the first glimmer to the ring and caption
const APART = 1               // seconds between two events; the blank lights slip in between

// Events and blank lights share one order, the blanks spread evenly between the events.
// `time`: seconds after the first light. A little early, a little late, so it never ticks like a clock.
export function revealOrder(events, blanks) {
  const random = randomSource(19), span = Math.max(1, events - 1) * APART
  return [
    ...Array.from({ length: events }, (_, i) => ({ event: i, time: i ? i * APART + (random() - .5) * .3 : 0 })),
    ...Array.from({ length: blanks }, (_, i) => ({ blank: i, time: (i + .5 + (random() - .5) * .5) / blanks * span })),
  ].sort((a, b) => a.time - b.time)
}

// The date of a memory runs through digits for a moment, then stands, from left to right. `age`: seconds since it began.
export const RUN = .85
export function runningDate(text, age) {
  if (age >= RUN) return text
  const digits = text.match(/\d/g).length
  let n = 0
  return text.replace(/\d/g, digit => { const i = n++; return age >= RUN * (.35 + .65 * (i + 1) / digits) ? digit : String((Math.floor(age * 24) * 7 + i * 3 + 1) % 10) })
}

// The clock of the opening. `finish()` lets it run faster for a moment, softly in and softly out, until the words stand.
export class Dawn {
  constructor() { this.clock = 0; this.hurry = null }

  get stands() { return this.clock >= STANDS }

  finish() { if (!this.hurry && STANDS - this.clock > HASTE) this.hurry = { from: this.clock, spent: 0 } }

  update(dt) {
    if (!this.hurry) return this.clock += dt
    const { from } = this.hurry, spent = this.hurry.spent += dt, share = Math.min(1, spent / HASTE)
    return this.clock = from + spent + (STANDS - from - HASTE) * share * share * (3 - 2 * share)
  }
}

export class Timeline {
  constructor(times) {
    this.times = times
    this.clock = null
    this.held = false
    this.shown = 0
  }

  get started() { return this.clock !== null }

  start() { this.clock ??= 0 }

  // Returns how many lights may be lit. While a photo is open the clock stands still.
  update(dt) {
    if (!this.started || this.held) return this.shown
    this.clock += dt
    while (this.shown < this.times.length && this.clock >= FIRST + this.times[this.shown]) this.shown++
    return this.shown
  }
}
