// Run alone after npm run build. Record the film's own RAF clock in Chrome.
import { mkdir, writeFile } from 'node:fs/promises'
import { launch, watchClock } from './live-clock.js'
import { preview } from 'vite'
import { LEAP } from '../src/act2.js'

const out = process.argv[2] ?? '.local/approach'
await mkdir(out, { recursive: true })
const server = await preview({ preview: { port: 4327 }, logLevel: 'error' })
const browser = await launch()
const context = await browser.newContext({ viewport: { width: 2560, height: 1440 } })
try {
  for (const name of ['cold', 'immediate', 'wait', 'photo']) {
    const page = await context.newPage()
    page.on('pageerror', e => { console.error(e); process.exitCode = 1 })
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype
      for (const key of ['compileShader', 'linkProgram', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D']) {
        const call = gl[key]
        gl[key] = function (...args) {
          if (window.counts) counts[key] = (counts[key] || 0) + 1
          return call.apply(this, args)
        }
      }
    })
    await page.goto(server.resolvedUrls.local[0] + '?review=1')
    const wait = watchClock(page)
    await wait(() => window.film?.dawn?.stands)
    await page.mouse.click(900, 1220)
    await wait(() => film.line.started)
    // Park the pointer before the measured second. Otherwise mouse.click can
    // teleport it across the screen one frame before the click and kick the camera.
    const arrow = await page.evaluate(() => [film.passage.x, film.passage.y])
    await page.mouse.move(...arrow)
    await page.evaluate(end => {
      const { horse, camera, passage, renderer, road } = film
      const rows = window.rows = [], v = camera.position.clone()
      const yaw = d => Math.atan2(d.x, d.z) * 180 / Math.PI
      const wrap = n => (n + 540) % 360 - 180
      document.querySelector('#arrow').addEventListener('click', () => { window.clickAt = performance.now() }, true)
      window.counts = {}
      let last
      function sample(t) {
        const now = performance.now(), group = horse.group, p = group.position
        const horseYaw = yaw(group.getWorldDirection(v)), bearing = yaw(v.subVectors(p, camera.position))
        const direction = camera.getWorldDirection(v).toArray(), viewYaw = yaw(v)
        rows.push({ t, now, dt: t - (last ?? t), clock: passage.clock, horseYaw, bearing,
          heading: wrap(horseYaw - bearing), viewHeading: wrap(horseYaw - viewYaw),
          position: p.toArray(), ndc: v.copy(p).project(camera).toArray(), clip: horse.clip, phase: horse.time, pace: passage.dash.pace,
          travel: road.uniforms.uTravel.value, eye: camera.position.toArray(), direction, gl: counts,
          size: [renderer.domElement.width, renderer.domElement.height] })
        last = t
        window.counts = {}
        if (passage.clock < end) requestAnimationFrame(sample)
        else window.done = true
      }
      requestAnimationFrame(sample)
    }, LEAP + 1.7)
    const ready = () => wait(() => !document.querySelector('#arrow').disabled)
    await ready()
    if (name === 'wait') await page.waitForTimeout(10000)
    if (name === 'photo') {
      await page.mouse.click(...await page.evaluate(() => [film.events[0].x, film.events[0].y]))
      await wait(() => document.querySelector('#viewer').dataset.flight === 'open')
      await page.mouse.move(...arrow)
      await page.keyboard.press('Escape')
      await wait(() => !film.line.held)
      await ready()
    }
    await page.mouse.click(...arrow)
    await wait(() => window.done)
    const rows = await page.evaluate(() => window.rows.filter(r => r.now >= clickAt - 1050).map(r => ({ ...r, ms: r.now - clickAt })))
    await writeFile(out + '/' + name + '.json', JSON.stringify(rows))
    await page.close()
    check(name, rows)
  }
} finally {
  await browser.close()
  await server.close()
}

function check(name, rows) {
  // The apparent turn is relative to the actual eye-to-horse ray (it starts off axis).
  // Ignore duplicate RAF timestamps and unwrap the 600 ms animation loop.
  const around = rows.filter(r => r.ms >= -200 && r.ms < 500)
  const steps = rows.slice(1).map((r, i) => {
    const prev = rows[i], step = (r.heading - prev.heading + 540) % 360 - 180
    const phase = r.phase - prev.phase - Math.min(50, r.dt) * prev.pace / 1000
    return { ...r, step, speed: step * 1000 / r.dt, error: Math.abs(phase - .6 * Math.round(phase / .6)) }
  }).filter(r => r.dt > 0)
  const motion = segment => {
    const accel = segment.slice(1).map((r, i) => Math.abs(r.speed - segment[i].speed) * 2000 / (r.dt + segment[i].dt))
    return { turn: Math.max(...segment.map(r => Math.abs(r.step))), peak: Math.max(...accel), slip: Math.max(...segment.map(r => r.error)) }
  }
  const frame = Math.max(...around.map(r => r.dt)), wall = Math.max(...around.slice(1).map((r, i) => r.now - around[i].now))
  const approach = motion(steps.filter(r => r.clock <= LEAP)), landing = motion(steps)
  const coldWork = around.some(({ gl }) => gl.compileShader || gl.linkProgram || gl.bufferData || gl.texImage2D)
  const start = rows.findIndex(r => r.clock !== null)
  const distance = r => Math.hypot(...r.position.map((p, i) => p - rows[start - 1].position[i]))
  const jump = distance(rows[start]), pull = distance(rows.find(r => r.clock >= 1))
  console.log(name, around[0].size, { frame, wall, approach, landing, jump, pull, coldWork, count: steps.length })
  if (frame >= 20 || wall >= 20 || landing.turn > 1 || landing.peak > 100 || landing.slip > 1e-6 ||
      jump > .001 || pull < .1 || coldWork || !steps.some(r => r.clip === 'leap') || steps.at(-1).clip !== 'run') process.exitCode = 1
}
