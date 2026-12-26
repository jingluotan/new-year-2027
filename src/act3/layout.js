// Where every line of the finale is written, for wide and for upright screens. No browser needed, so it can be tested.
import { HORIZON, W } from './stage.js'

const BRUSH = '"Ma Shan Zheng"', PEN = '"Great Vibes"'
const filled = lines => (lines ?? []).filter(line => line.trim()).slice(0, 6)
const longest = lines => Math.max(1, ...lines.map(line => [...line].length))
const write = (lines, x, first, step, size, align) => lines.map((text, i) => ({ text, x, y: first + i * step, size, align, font: BRUSH, gold: 0, light: 1.35 }))
// Up to six lines on each side of the castle, above the lanterns. Both sides share size and distance and are centred at one height. `low`: a low window, where the buttons reach further down.
function beside(left, right, low) {
  const most = Math.max(left.length, right.length), step = most < 2 ? 0 : Math.min(104, 270 / (most - 1)), size = Math.min(62, step ? step * .92 : 62, 640 / longest([...left, ...right]))
  const side = (lines, x) => write(lines, x, (low ? 416 : 382) - (lines.length - 1) / 2 * step, step, size)
  return { left: side(left, 384), right: side(right, W - 384) }
}
// On an upright screen both stand in the sky above the castle: left ones at the left edge, right ones below them at the right edge.
// Sizes: 3 units are 1 px on a screen 390 px wide, so nothing gets smaller than 14 px.
function above(left, right) {
  const rows = Math.max(0, left.length - 1) + Math.max(0, right.length - 1), gap = left.length && right.length ? 136 : 0, step = Math.min(88, (690 - gap) / Math.max(1, rows))
  const size = Math.max(43, Math.min(60, step * .92, 1080 / longest([...left, ...right]))), first = HORIZON - 1300 + (690 - gap - rows * step) / 2
  return { left: write(left, W / 2 - 540, first, step, size, 'left'), right: write(right, W / 2 + 540, first + Math.max(0, left.length - 1) * step + gap, step, size, 'right') }
}
// The last message stands in the middle of the picture, over the towers and clear of the sheep: a small line, and below it the figures of the new year.
const PRINT = '"Noto Serif SC"'
export function message(story, stage = 'wide') {
  const up = stage === 'upright', text = story.welcome ?? '', count = Math.max(1, [...text].length), y = up ? HORIZON - 620 : 412, room = up ? 1000 : 1060
  return {
    line: { text, x: W / 2, y, size: Math.min(up ? 112 : 118, room / (count * 1.30)), space: .30, font: PRINT },
    year: { text: String(Number(story.year) + 1), high: up ? 330 : 372, wide: up ? 960 : 1080, bottom: y + (up ? 400 : 440) },
  }
}
export function layout(story, stage = 'wide', low = false) {
  const up = stage === 'upright', closing = story.closingLine ?? '', count = Math.max(1, [...closing].length)
  return {
    ...(up ? above : beside)(filled(story.leftCard), filled(story.rightCard), low),
    title: { text: `Happy New Year ${Number(story.year) + 1}`, x: W / 2, y: up ? HORIZON + 336 : 1212, size: 116, font: PEN, gold: 1, light: 1.15 },
    closing: { text: closing, x: W / 2, y: up ? HORIZON + 470 : 1346, size: up ? Math.max(43, Math.min(62, 1080 / count)) : Math.min(62, 1000 / count), font: BRUSH, gold: 0, light: 1.25 },
  }
}
