// node tests/phone.js    ten memories on phones with touch: every note readable, one at a time where they do not all fit. Needs a build first.
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const folder = process.argv.find(a => a.startsWith('--out='))?.slice(6) ?? 'design/web-round-4'
await mkdir(folder, { recursive: true })
const server = await preview({ preview: { port: 4390 }, logLevel: 'error' }), home = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const base = JSON.parse(await readFile('public/story.json')), days = ['2026-01-18', '2026-05-02', '2026-07-23', '2026-11-08']
let bad = 0
const run = async (width, height, count) => {
  const name = `${width}x${height}, ${count} events`, say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', name + ':', what); if (!passed) bad++ }
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await context.newPage()
  page.on('pageerror', error => say(String(error), false))
  const events = [...base.events, ...days.map((date, i) => ({ ...base.events[i], date }))].slice(0, count).sort((a, b) => a.date.localeCompare(b.date))
  await page.route('**/story.json', route => route.fulfill({ json: { ...base, events } }))
  await page.goto(home + '?review=1&fixed=1'); await page.waitForSelector('body.ready')
  await page.evaluate(() => film.skip(film.STANDS + .2)); await page.touchscreen.tap(width / 2, height / 2); await page.evaluate(() => film.skip(24 + film.TURN + film.HOLD)); await page.waitForTimeout(1300)
  const state = () => page.evaluate(() => ({
    turns: document.body.classList.contains('taking-turns'),
    notes: film.events.map(({ button, x, y }) => { const s = button.querySelector('span'), b = s.getBoundingClientRect(); return { x, y, shown: getComputedStyle(s).opacity > .5, size: Math.min(...[s, s.querySelector('time')].map(e => parseFloat(getComputedStyle(e).fontSize))), left: b.left, right: b.right } }),
  }))
  let now = await state()
  say(`smallest text ${Math.min(...now.notes.map(n => n.size)).toFixed(1)} px`, now.notes.every(n => n.size >= 12))
  say('no note leaves the screen', now.notes.every(n => n.left >= 0 && n.right <= width))
  say(now.turns ? 'one note at a time' : 'all notes at once', now.notes.filter(n => n.shown).length === (now.turns ? 1 : count))
  if (now.turns) {
    // A touch on open sky brings up the note of the nearest light. (Right beside a light the browser takes it for a touch on the light.)
    const at = await page.evaluate(() => {
      const shown = film.events.find(({ button }) => button.classList.contains('near'))
      for (let y = 20; y < innerHeight; y += 12) for (let x = 12; x < innerWidth; x += 12) {
        const [near, next] = film.events.map(e => ({ e, d: Math.hypot(e.x - x, e.y - y) })).sort((a, b) => a.d - b.d)
        if (near.e !== shown && near.d > 56 && next.d - near.d > 8 && !document.elementFromPoint(x, y)?.closest('button')) return [x, y]
      }
    })
    await page.touchscreen.tap(...at); await page.waitForTimeout(600); now = await state()
    const near = now.notes.reduce((a, b) => Math.hypot(b.x - at[0], b.y - at[1]) < Math.hypot(a.x - at[0], a.y - at[1]) ? b : a)
    say('a touch shows the note of the nearest light', near.shown && now.notes.filter(n => n.shown).length === 1)
  }
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${folder}/40-phone-${width}-${count}-events.jpg`, type: 'jpeg', quality: 85 })
  await page.touchscreen.tap(now.notes[1].x, now.notes[1].y)
  await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open', null, { timeout: 8000 })
  say('a touch on a light opens its photo', (await page.textContent('#viewer p')) === events[1].note)
  await context.close()
}
for (const result of await Promise.allSettled([[390, 844, 6], [390, 844, 7], [390, 844, 10], [360, 740, 10], [844, 390, 10]].map(args => run(...args)))) if (result.status === 'rejected') { bad++; console.log('FAIL', result.reason.message.split('\n')[0]) }
await browser.close(); await server.close()
process.exitCode = bad ? 1 : 0
