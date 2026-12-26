import { chromium } from 'playwright-core'

// Use installed Chrome and its real animation clock, without a desktop window
// that Windows can minimise. Keep one foreground tab per visit.
export const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })

// A minimised page can still report "visible" while delivering just one RAF
// per second. Sample on a timer so the diagnostic works even if RAF stops.
export function watchClock(page) {
  const stalled = page.waitForFunction(() => {
    const now = performance.now(), filmTime = window.film?.lens?.uTime.value
    if (filmTime === undefined) return
    if (!window.clockSample) {
      const sample = window.clockSample = { at: now, filmTime, frames: 0 }
      requestAnimationFrame(function count() { sample.frames++; requestAnimationFrame(count) })
    }
    const sample = window.clockSample, wall = (now - sample.at) / 1000
    if (wall < 2) return
    const elapsed = filmTime - sample.filmTime
    if (sample.frames < 10 * wall && elapsed < wall / 2) {
      return `Slow test window: ${sample.frames} animation frames in ${wall.toFixed(2)} s, film advanced ${elapsed.toFixed(2)} s, ${document.visibilityState}, focus ${document.hasFocus()}`
    }
    Object.assign(sample, { at: now, filmTime, frames: 0 })
  }, null, { polling: 500, timeout: 0 }).then(async message => { throw new Error(await message.jsonValue()) })
  return (...args) => Promise.race([page.waitForFunction(...args), stalled])
}
