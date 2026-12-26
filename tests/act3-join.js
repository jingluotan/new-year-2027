// Act 3 loads behind act 1: how long are the frames meanwhile? Then the hand-over in the black after act 2. At 2560x1440.
import { chromium } from 'playwright-core'; import { createServer } from 'vite'
const s = await createServer({ server: { port: 4396, hmr: false, watch: null }, logLevel: 'error' }); await s.listen()
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 2560, height: 1440 } })
p.on('pageerror', e => console.log('ERR', e)); p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 300)) })
await p.addInitScript(() => {
  window.frames_ = []; let last
  const f = n => { if (last && document.body?.classList.contains('ready')) window.frames_.push([n - last, !window.film?.act]); last = n; requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
await p.goto('http://localhost:4396/?review=1&fixed=1')
await p.waitForFunction(() => window.film?.act, null, { timeout: 60000 })
await p.waitForTimeout(1500)
const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) process.exitCode = 1 }
const slow = await p.evaluate(() => window.frames_.filter(f => f[1]).map(f => Math.round(f[0])))
console.log(slow.length + ' frames while loading')
say('no visible stall while act 3 loads: longest frames ' + slow.sort((a, b) => b - a).slice(0, 4).join(', ') + ' ms', !(slow[0] > 60))
await p.evaluate(() => { const f = window.film; f.skip(f.STANDS + .2); document.getElementById('begin').click(); f.skip(34 + f.TURN + f.HOLD); document.body.classList.add('leaving'); f.passage.start(); f.skip(16.2) })
await p.waitForFunction(() => window.film.onStage, null, { timeout: 15000 }); await p.waitForTimeout(5000)
const now = await p.evaluate(() => ({ t: window.film.act.time, sound: window.film.act.sounding, act: document.body.dataset.act, dark: document.body.classList.contains('dark'), labels: getComputedStyle(document.getElementById('sky')).display }))
say('act 3 took over at the black and runs with its score', now.act === '3' && now.t > 4 && now.sound && !now.dark && now.labels === 'none')
await b.close(); await s.close()
