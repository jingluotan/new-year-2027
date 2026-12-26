// node tests/opening.js   every frame of the opening on the film's own clock, at 2560x1440 in Chrome: from the black through the point of light and the words
//                         to the click, the year and the horse on its road. None may take longer than LIMIT. Needs a build first. --wait=seconds before the first click (default: two runs;
//                         the early one brings the words to their place, a second click starts the film).
import { launch, watchClock } from './live-clock.js'
import { preview } from 'vite'

const LIMIT = 21, waits = process.argv.find(a => a.startsWith('--wait='))?.slice(7).split(',').map(Number) ?? [1.2, 7]
const server = await preview({ preview: { port: 4329 }, logLevel: 'error' })
try {
  for (const wait of waits) {
    // A new browser every time: nothing is compiled or loaded yet.
    const browser = await launch()
    try { await visit(browser, wait) } finally { await browser.close() }
  }
} finally { await server.close() }

async function visit(browser, wait) {
  const page = await (await browser.newContext({ viewport: { width: 2560, height: 1440 } })).newPage()
  page.on('pageerror', error => { console.log(String(error)); process.exitCode = 1 })
  await page.addInitScript(() => {
    window.calls = {}; window.frames_ = []; window.marks = []
    for (const key of ['compileShader', 'linkProgram', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap', 'bufferData', 'getProgramParameter', 'readPixels']) {
      const call = WebGL2RenderingContext.prototype[key]
      WebGL2RenderingContext.prototype[key] = function (...args) { const begin = performance.now(), result = call.apply(this, args), long = performance.now() - begin; calls[key] = (calls[key] ?? 0) + 1; if (long > 4) calls[key + ' ms'] = Math.round(long); return result }
    }
    new PerformanceObserver(list => { for (const task of list.getEntries()) marks.push([Math.round(task.startTime), Math.round(task.duration)]) }).observe({ entryTypes: ['longtask'] })
    let last
    const tick = now => {
      if (last && window.film?.lens && document.body.classList.contains('ready')) frames_.push({ at: now, long: now - last, clock: film.lens.uTime.value, open: film.opened === null ? null : film.lens.uTime.value - film.opened, calls })
      calls = {}; last = now; requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.goto(server.resolvedUrls.local[0] + '?review=1')
  const until = watchClock(page)
  await until(seconds => window.film?.lens?.uTime.value > seconds, wait)
  await page.mouse.move(900, 1220); await page.mouse.click(900, 1220)
  if (await page.evaluate(() => film.opened === null)) { await until(() => film.dawn.clock > film.CLEAR + 1); await page.mouse.click(905, 1220) }
  await until(() => window.film.opened !== null && window.film.lens.uTime.value - window.film.opened > 12, null, { timeout: 40000 })
  const { frames, marks } = await page.evaluate(() => ({ frames: frames_, marks }))
  const shown = frames.filter(f => f.clock > .1), slow = shown.filter(f => f.long > (f.clock < .7 ? 50 : LIMIT))   // nobody sees a long frame while all is still black
  const sorted = shown.map(f => f.long).sort((a, b) => a - b)
  console.log(`click after ${wait} s: ${shown.length} frames, 99 % within ${sorted[Math.floor(sorted.length * .99)].toFixed(1)} ms, longest ${sorted.at(-1).toFixed(1)} ms`)
  for (const f of slow) console.log(`  ${f.long.toFixed(1)} ms ${f.open === null ? 'opening, second ' + f.clock.toFixed(2) : f.open.toFixed(2) + ' s after the click'}`, JSON.stringify(f.calls), 'script', JSON.stringify(marks.filter(([start, long]) => start < f.at && start + long > f.at - f.long - 60)))
  if (slow.length) process.exitCode = 1
}
