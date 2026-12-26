// The way from 'Amberlight' to 'Soar' in the running film: usual, with a score that arrives late, with an early click, muted, and with a hidden tab.
// Then the same on a pretended iPhone, where a page cannot set the volume; there the sound is measured where it leaves the page.
import { chromium } from 'playwright-core'; import { createServer } from 'vite'
import { CUE } from '../src/act2.js'
import { BURST, level } from '../src/act3/timeline.js'
import { falling, rising } from '../src/fade.js'
const server = await createServer({ server: { port: 4391, hmr: false, watch: null }, logLevel: 'error' }); await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) process.exitCode = 1 }

// Opens the film, goes to the arrow and to just before the music begins to fade. `skipped`: seconds between the click on the words and the arrow.
async function film({ late = 0, skipped = 24, hold = null, phone = false, refused = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  page.on('pageerror', error => say(String(error), false))
  if (phone) await page.addInitScript(pretend, refused)
  if (late) await page.route(/soar\.mp3/, async route => { await hold; await route.continue() })
  await page.goto(server.resolvedUrls.local[0] + '?review=1&fixed=1')
  await page.waitForFunction(() => window.film?.act, null, { timeout: 60000 })
  await page.evaluate(() => window.film.skip(window.film.STANDS + .2)); await page.waitForTimeout(100)
  await page.mouse.click(400, 225)
  await page.evaluate(s => { const f = window.film; f.skip(s); f.passage.start(); f.skip(9.4) }, skipped)
  await page.evaluate(to => window.film.skip(to - window.film.passage.after), CUE.hush - .1)
  // Every frame: how loud both are, 0 when one is not playing.
  await page.evaluate(() => { window.tape = []; const note = () => { const { music: { audio }, act, onStage, passage } = window.film; window.tape.push({ first: audio.paused || audio.muted ? 0 : window.film.music.level, second: act.sounding ? act.score.level : 0, at: onStage ? act.time : passage.after - 14.3, onStage, gap: onStage && act.sounding ? act.score.clock - act.time : 0 }); requestAnimationFrame(note) }; note() })
  return page
}
// Runs in the page: the volume ignores being set. `refused`: the first audio context never starts.
function pretend(refused) {
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get: () => 1, set() {}, configurable: true })
  const Real = window.AudioContext, connect = AudioNode.prototype.connect
  window.ears = []; window.meters = []
  window.AudioContext = class extends Real {
    constructor() { super(); this.stuck = refused && !window.ears.length; window.ears.push(this) }
    get state() { return this.stuck ? 'suspended' : super.state }
    resume() { return this.stuck ? new Promise(() => {}) : super.resume() }
  }
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && this.context instanceof Real) { const meter = this.context.createAnalyser(); meter.fftSize = 8192; connect.call(this, meter); window.meters.push(meter) }
    return connect.call(this, to, ...rest)
  }
  window.loud = i => { const data = new Float32Array(8192); window.meters[i]?.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length) }
}
const until = (page, t) => page.waitForFunction(t => window.film.onStage && window.film.act.time > t, t, { timeout: 40000 })
const tape = page => page.evaluate(() => window.tape)
const jump = list => Math.max(...list.slice(1).map((now, i) => Math.max(Math.abs(now.first - list[i].first), Math.abs(now.second - list[i].second))))

const hide = (page, hidden) => page.evaluate(hidden => { if (hidden) Object.defineProperty(document, 'hidden', { value: true, configurable: true }); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) }, hidden)
// Never both. Returns the seconds of silence between them.
function apart(list, name) {
  const pause = list.find(now => now.second > 0)?.at - list.findLast(now => now.first > 0).at
  say(`${name}never both, ${pause.toFixed(1)} s of silence between them, no step above ${jump(list).toFixed(3)}`, list.every(now => !now.first || !now.second) && pause > .4 && jump(list) < .06)
  return pause
}

await Promise.all([async () => {
  const page = await film(); await until(page, BURST + 1)
  const list = await tape(page), first = at => list.find(now => now.at >= at)
  say('the breath is short', apart(list, '') < 1.1)
  say(`Amberlight fades over ${CUE.dark - CUE.hush} s in even steps, Soar over 4 s`, Math.abs(first(CUE.dark - 14.3 - (CUE.dark - CUE.hush) / 2).first - .975 * falling(.5)) < .01 && Math.abs(first(2).second - level(2) * rising(.5)) < .015 && first(4.3).second > level(4) * .95)
  const line = list.filter(now => now.onStage && now.at > 4.3).map(now => now.second)
  say(`then Soar never sinks, from ${line[0].toFixed(2)} under the sheep to ${line.at(-1).toFixed(2)} at the burst`, line.every((now, i) => !i || now >= line[i - 1] - 1e-4) && line.at(-1) > .5)
  say('the score and the picture are together', list.filter(now => now.at > 1).every(now => Math.abs(now.gap) < .15))
  await page.close()
}, async () => {
  let arrive; const page = await film({ late: 1, skipped: 6, hold: new Promise(done => { arrive = done }) }); await until(page, 3)
  const waiting = (await tape(page)).at(-1); arrive(); await until(page, 11)
  const list = await tape(page)
  say('an early click and a late score: Amberlight has gone and does not come back', waiting.first === 0 && waiting.second === 0 && list.at(-1).first === 0)
  say('then Soar fades in all the same', apart(list, 'late: ') > 3 && list.at(-1).second > .35)
  await page.close()
}, async () => {
  const page = await film(), press = () => page.evaluate(() => document.getElementById('sound').click())
  await press(); await page.waitForTimeout(300); await page.evaluate(() => { window.tape.length = 0 }); await until(page, 5)
  say('muted, both stay silent', (await tape(page)).every(now => now.first === 0 && now.second < .01))
  await press(); await page.waitForTimeout(400)
  say('and the sound comes back', (await tape(page)).at(-1).second > .3)
  await page.close()
}, async () => {
  const page = await film(), playing = () => page.evaluate(() => [!window.film.music.audio.paused, window.film.act.sounding].join())
  const rest = async () => { await hide(page, true); await page.waitForTimeout(300); const quiet = await playing(); await hide(page, false); await page.waitForTimeout(300); return [quiet, await playing()].join(' ') }
  const one = await rest(); await until(page, 2); const two = await rest()
  say('a hidden tab stops each of them, and it comes back', one === 'false,false true,false' && two === 'false,false false,true')
  await page.close()
}].map(run => run()))

await Promise.all([async () => {
  const page = await film({ phone: true })
  const start = await page.evaluate(() => ({ level: window.film.music.level, ears: window.ears.length, routed: !!window.film.music.ear }))
  say(`iPhone: the gain node does what the volume does elsewhere (${start.level.toFixed(3)} after the swell)`, start.routed && Math.abs(start.level - .975) < .01)
  await until(page, 7.4)
  const list = await tape(page)
  say('iPhone: the same fades', apart(list, 'iPhone: ') < 1.1 && list.some(now => now.first > .2 && now.first < .3))
  say('iPhone: both tracks share the context that the click has unlocked', await page.evaluate(() => window.ears.length === 1 && window.film.act.sounding))
  await page.close()
}, async () => {
  const page = await film({ phone: true }), loud = () => page.evaluate(() => window.loud(0))
  await page.evaluate(() => { window.film.music.audio.currentTime = 45 })              // the track itself begins with silence
  await page.waitForTimeout(600); const open = await loud()
  await page.evaluate(() => document.getElementById('sound').click()); await page.waitForTimeout(400); const muted = await loud()
  await page.evaluate(() => document.getElementById('sound').click()); await page.waitForTimeout(400); const back = await loud()
  say(`iPhone: heard ${open.toFixed(3)}, muted ${muted.toFixed(3)}, again ${back.toFixed(3)}`, open > .005 && muted < 1e-4 && back > .005)
  await hide(page, true); await page.waitForTimeout(400); const quiet = await page.evaluate(() => window.film.music.audio.paused)
  await hide(page, false); await page.waitForTimeout(400); const first = await page.evaluate(() => !window.film.music.audio.paused)
  await until(page, 5); await hide(page, true); await page.waitForTimeout(400); const still = await page.evaluate(() => !window.film.act.sounding)
  await hide(page, false); await page.waitForTimeout(500)
  say('iPhone: a hidden tab stops each of them, and it comes back', quiet && first && still && await page.evaluate(() => window.film.act.sounding && window.film.music.audio.paused && window.loud(1) > .001))
  await page.close()
}, async () => {
  const page = await film({ phone: true, refused: true })
  const before = await page.evaluate(() => !window.film.music.audio.paused && !window.film.music.ear)
  await until(page, 4); const list = await tape(page)
  say('iPhone, audio context refused: the track plays directly and stops in the black, the score follows', before && list.at(-1).first === 0 && list.at(-1).second > .15)
  await page.close()
}, async () => {
  // A folded finger opens the film: for the browser that is no click. Playwright's own calls would count as one, so the page is asked through the protocol.
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } }), line = await page.context().newCDPSession(page)
  const ask = async expression => (await line.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value
  await page.addInitScript(pretend, false)
  await page.goto(server.resolvedUrls.local[0] + '?review=1&fixed=1')
  while (!await ask('!!window.film?.act')) await new Promise(next => setTimeout(next, 200))
  await ask("film.skip(film.STANDS + .2); document.getElementById('begin').click(); film.skip(6)")
  await new Promise(next => setTimeout(next, 500))
  const waiting = await ask('film.music.audio.paused && !film.music.ear')
  await page.mouse.click(5, 440); await new Promise(next => setTimeout(next, 1500))
  const heard = await ask('film.music.audio.paused ? 0 : film.music.ear ? loud(0) : 0')
  say(`iPhone: opened by a finger it waits for the first touch, then it is heard (${heard.toFixed(4)})`, waiting && heard > 1e-4)
  await page.close()
}].map(run => run()))
await browser.close(); await server.close()
