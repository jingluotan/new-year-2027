// node tests/act3-review.js shots [filter]    every shot into design/web-act3 (JPG; pages side by side); --widths=1440,2560
// node tests/act3-review.js cards             other texts: 1, 2, 5 and 6 lines, an empty side, long lines, a phone
// node tests/act3-review.js fps               frame rate at 2560x1440 in shots 4, 6 and 8
// node tests/act3-review.js flicker           frames one after the other while the camera moves: no pixel may jump
// node tests/act3-review.js endless           the show after the words: frame rate, an hour of it without growing, the music across its seam, a hidden tab
// node tests/act3-review.js check             plays act 3 to the end in real time and clicks into the sky
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const [mode = 'shots', filter = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const option = (name, value) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? value
const folder = option('out', 'design/web-act3'), widths = option('widths', '1440').split(',').map(Number)
const server = await createServer({ server: { port: 4391, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const problems = []
async function open(width, query = '', freeze = false, story = null, height = Math.round(width * 9 / 16), reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion })
  if (story) await page.route('**/story.json', async route => { const response = await route.fetch(); await route.fulfill({ response, json: { ...await response.json(), ...story } }) })
  page.on('pageerror', error => problems.push(String(error)))
  page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !/404|preloaded using link|ReadPixels|^[IW]\d{4} |^INFO: |GPU stall/.test(message.text())) problems.push(message.text().slice(0, 1800)) })
  if (freeze) await page.addInitScript(() => { const next = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = work => window.act3 ? 0 : next(work) })
  await page.goto(`${url}?act=3${query}`)
  await page.waitForFunction(() => window.act3 && document.body.classList.contains('ready'), null, { timeout: 30000 }).catch(error => { console.log(problems.join('\n')); throw error })
  return page
}
// name: second. Shot 4 is a sequence.
export const SHOTS = {
  '1-arrival-a': .9, '1-arrival-b': 1.5, '1-arrival-c': 2.6, '1-scratch': 3.9, '1-hop-left': 5.95, '1-hop-right': 7.35, '2-hush': 9.6,
  '3-rise-a': 10.75, '3-rise-b': 11.45, '3-rise-c': 12.3, '3-rise-d': 13.2, '3-rise-e': 14.7, '3-rise-f': 15.7,
  '4-burst-a': 16.5, '4-burst-b': 17.1, '4-burst-c': 17.32, '4-burst-d': 17.5, '4-burst-e': 17.8, '4-burst-f': 18.3, '4-burst-g': 18.9,
  '5-lake-a': 20.2, '5-lake-b': 21.8, '5-lake-c': 23.6, '6-fans': 26.0, '6-crown': 28.0, '6-title': 29.4, '6-closing': 30.9, '7-words-a': 34, '7-words-b': 39.5, '8-stay': 46, '8-click': 47.1,
}
if (mode === 'shots') {
  await mkdir(folder, { recursive: true })
  const jobs = widths.flatMap(width => { const names = Object.keys(SHOTS).filter(name => filter.split(',').some(part => name.includes(part))); return [0, 1, 2].map(k => [width, names.slice(Math.floor(names.length * k / 3), Math.floor(names.length * (k + 1) / 3))]) }).filter(job => job[1].length)
  const work = async () => { while (jobs.length) {
    const [width, names] = jobs.shift(), page = await open(width, '&fixed=1', true)
    await page.addStyleTag({ content: '#cursor{display:none}#film,#credit,nav{transition:none!important}#opening{display:none!important}' })
    await page.waitForFunction(() => !document.body.classList.contains("dark")); for (const name of names) {
      await page.evaluate(([time, name]) => { const act = window.act3; if (name === '8-click') { act.skip(46.1 - act.time); act.launch(.36, .16); act.skip(.35); act.launch(.66, .2) } act.skip(time - act.time); act.draw() }, [SHOTS[name], name])
      await page.waitForTimeout(80)
      await page.evaluate(() => window.act3.draw())
      await page.screenshot({ path: `${folder}/${name}-${width}.jpg`, type: 'jpeg', quality: 85 })
    }
    await page.close()
  } }
  await Promise.all([work(), work(), work()])
} else if (mode === 'cards') {
  await mkdir(folder, { recursive: true })
  const lines = n => ['新的一年，慢慢来', '记得早点睡', '有空一起吃火锅', '春天去看花，秋天去爬山', '想说的话都写在这里了', '明年见'].slice(0, n), long = '愿你一直有人陪着看烟花也有人等你回家'
  await Promise.all([
    ['one-six', { leftCard: lines(1), rightCard: lines(6) }], ['two-five', { leftCard: lines(2), rightCard: lines(5) }], ['empty-long', { leftCard: [], rightCard: [long, long, long] }],
    ['phone', {}, 390, 844], ['phone-wide', {}, 844, 390], ['phone-burst', {}, 390, 844, 18.3], ['phone-crown', {}, 390, 844, 28.9],
  ].map(async ([name, story, width = 1440, height, at]) => {
    const page = await open(width, '&fixed=1', true, story, height)
    await page.addStyleTag({ content: '#cursor{display:none}#film,#credit,nav{transition:none!important}#opening{display:none!important}' })
    await page.evaluate(at => { const act = window.act3; act.skip(at ?? act.end + 3); act.draw() }, at)
    await page.waitForFunction(() => !document.body.classList.contains('dark')); await page.evaluate(() => window.act3.draw())
    await page.screenshot({ path: `${folder}/${name}.jpg`, type: 'jpeg', quality: 85 })
  }))
} else if (mode === 'fps') {
  for (const [name, at, seconds] of [['shot 1', .3, 3], ['shot 3', 11, 5], ['shot 4', 16.6, 3], ['shot 5', 19.5, 5], ['shot 6', 25.2, 5.5], ['shot 8 with a click every 0.2 s', 44, 5]]) {
    const page = await open(2560, `&fixed=1&at=${at}`)
    const { times } = await page.evaluate(([seconds, click]) => new Promise(done => {
      const times = [], begin = performance.now(); let last, next = 0
      const count = now => { if (last) times.push(now - last); last = now
        if (click && now - begin > next) { next += 200; window.act3.launch(.2 + .6 * Math.random(), .1 + .3 * Math.random()) }
        now - begin < seconds * 1000 ? requestAnimationFrame(count) : done({ times }) }
      requestAnimationFrame(count)
    }), [seconds, name.includes('click')])
    const cost = await page.evaluate(() => { const { act3 } = window, gl = document.getElementById('film').getContext('webgl2'), one = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)
      sync(); const start = performance.now(); for (let i = 0; i < 40; i++) act3.draw(); sync(); return (performance.now() - start) / 40 })
    times.sort((a, b) => a - b)
    console.log(`${name}: ${(1000 * times.length / times.reduce((a, b) => a + b)).toFixed(0)} fps, 99 % within ${times[Math.floor(times.length * .99)].toFixed(1)} ms, slowest ${times.at(-1).toFixed(1)} ms, drawing cost ${cost.toFixed(1)} ms`)
    await page.close()
  }
} else if (mode === 'flicker') {
  // While the camera comes down after the climax (22, 23.5) every grain moves over the pixels. So there the light of blocks of 16 pixels must run smoothly;
  // the same second with a still camera (reduced motion) is measured pixel by pixel, like the slow approach at 14.2.
  for (const width of [2560, 1440]) for (const [motion, seconds] of [['no-preference', [14.2, 22, 23.5]], ['reduce', [22]]]) {
    const page = await open(width, '&fixed=1', true, null, undefined, motion)
    for (const from of seconds) for (const [name, big, low, high, rough] of await page.evaluate(from => {
      const act = window.act3, canvas = document.getElementById('film'), gl = canvas.getContext('webgl2'), { width: w, height: h } = canvas, frames = []
      const parts = { castle: [.25, .42, .5, .22], steps: [.24, .37, .22, .05] }
      act.skip(from - act.time)
      for (let i = 0; i < 12; i++) {
        act.skip(1 / 60); act.draw()
        frames.push(Object.values(parts).map(([x, y, a, b]) => { const W = Math.round(a * w), H = Math.round(b * h), px = new Uint8Array(W * H * 4); gl.readPixels(Math.round(x * w), Math.round(y * h), W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px }))
      }
      return Object.keys(parts).map((name, k) => {
        let jumps = 0, count = 0
        const light = frames.map(f => f[k].reduce((sum, v, i) => i % 4 === 3 ? sum : sum + v, 0) / f[k].length)
        for (let j = 1; j < 11; j++) { const [a, b, c] = [frames[j - 1][k], frames[j][k], frames[j + 1][k]]; for (let i = 0; i < b.length; i += 4, count++) if (Math.abs(b[i] - (a[i] + c[i]) / 2) > 25) jumps++ }
        const W = Math.round(parts[name][2] * w), n = 16, bends = []
        const blocks = frames.map(({ [k]: px }) => { const list = []; for (let y = 0; (y + n) * W * 4 <= px.length; y += n) for (let x = 0; x + n <= W; x += n) { let sum = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = ((y + j) * W + x + i) * 4; sum += px[p] + px[p + 1] + px[p + 2] } list.push(sum / 3 / n / n) } return list })
        for (let j = 1; j < 11; j++) blocks[j].forEach((v, i) => bends.push(Math.abs(v - (blocks[j - 1][i] + blocks[j + 1][i]) / 2)))
        bends.sort((a, b) => a - b)
        return [name, jumps / count, Math.min(...light), Math.max(...light), bends[Math.floor(bends.length * .99)]]
      })
    }, from)) {
      const moving = from > 20 && motion !== 'reduce', calm = moving ? rough < 4 : big < .01 && high / low < 1.02
      console.log(calm ? 'ok  ' : 'FAIL', `${width} px, second ${from}${moving ? ', camera moving' : ''}, ${name}: blocks of 16 pixels jump by ${rough.toFixed(1)} of 255, ${(big * 100).toFixed(2)} % of the pixels jump, light steady within ${((high / low - 1) * 100).toFixed(1)} %`)
      if (!calm) problems.push('flicker')
    }
    await page.close()
  }
  // The last message in front of castle and fireworks: its dots shimmer, but nothing jumps and the light stays.
  for (const [width, height] of [[2560, 1440], [1440, 810], [390, 844]]) {
    const page = await open(width, '&fixed=1', true, null, height)
    const [big, low, high, dark] = await page.evaluate(() => {
      const act = window.act3, canvas = document.getElementById('film'), gl = canvas.getContext('webgl2'), { width: w, height: h } = canvas, tall = h > w
      const [x, y, W, H] = (tall ? [.10, .40, .80, .13] : [.29, .41, .42, .23]).map((v, i) => Math.round(v * (i % 2 ? h : w))), frames = []
      act.skip(act.arrive + 7 - act.time)
      for (let i = 0; i < 12; i++) { act.skip(1 / 60); act.draw(); const px = new Uint8Array(W * H * 4); gl.readPixels(x, h - y - H, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); frames.push(px) }
      let jumps = 0, count = 0
      const light = frames.map(f => f.reduce((sum, v, i) => i % 4 === 3 ? sum : sum + v, 0) / f.length)
      for (let j = 1; j < 11; j++) for (let i = 0; i < frames[j].length; i += 4, count++) if (Math.abs(frames[j][i] - (frames[j - 1][i] + frames[j + 1][i]) / 2) > 25) jumps++
      // How much brighter the letters are than what is behind them, in screen values (2 is about 5 times the light).
      const all = []; for (let i = 0; i < frames[0].length; i += 4) all.push(frames[0][i] + frames[0][i + 1] + frames[0][i + 2]); all.sort((a, b) => a - b)
      return [jumps / count, Math.min(...light), Math.max(...light), all[Math.floor(all.length * .9)] / (all[Math.floor(all.length * .4)] + 1)]
    })
    const calm = big < .02 && high / low < 1.03 && dark > 2
    console.log(calm ? 'ok  ' : 'FAIL', `${width} px, the last message: ${(big * 100).toFixed(2)} % of the pixels jump, light steady within ${((high / low - 1) * 100).toFixed(1)} %, letters ${dark.toFixed(1)} times as bright as what is behind`)
    if (!calm) problems.push('flicker of the last message')
    await page.close()
  }
} else if (mode === 'endless') {
  const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) problems.push(what) }
  const page = await open(2560, '&fixed=1&at=48'), cdp = await page.context().newCDPSession(page)
  const rate = seconds => page.evaluate(seconds => new Promise(done => { const times = [], begin = performance.now(); let last; const count = now => { if (last) times.push(now - last); last = now; if (now - begin < seconds * 1000) return requestAnimationFrame(count); times.sort((a, b) => a - b); done({ fps: 1000 * times.length / times.reduce((a, b) => a + b), p99: times[Math.floor(times.length * .99)], worst: times.at(-1) }) }; requestAnimationFrame(count) }), seconds)
  const weigh = async () => { await cdp.send('HeapProfiler.collectGarbage'); return { heap: (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6, ...await page.evaluate(() => ({ ...window.act3.info(), voices: window.act3.score.voices })) } }
  // The words go, the last message arrives with its salute, the full show comes back: all in these 24 s.
  let now = await rate(24)
  say(`${now.fps.toFixed(0)} fps over 24 s with the last message and a salvo, 99 % within ${now.p99.toFixed(1)} ms, slowest ${now.worst.toFixed(1)} ms`, now.fps > 200)
  // Half a minute of the show without drawing: how many sparks burn as a rule. One moment alone could be a salvo.
  const usual = () => page.evaluate(() => { const list = []; for (let i = 0; i < 60; i++) { window.act3.skip(.5); list.push(window.act3.info().sparks) } return list.sort((a, b) => a - b)[30] })
  const sparks = await usual(), before = await weigh()
  await page.evaluate(() => { const a = window.act3; a.skip(3600) }); await page.waitForTimeout(1500)
  const later = await usual(), after = await weigh(), time = await page.evaluate(() => window.act3.time)
  say(`an hour later (second ${time.toFixed(0)}): ${before.heap.toFixed(1)} MB before, ${after.heap.toFixed(1)} MB after; shapes ${before.geometries} and ${after.geometries}, pictures ${before.textures} and ${after.textures}, sparks as a rule ${sparks} and ${later}`, after.heap < before.heap + 2 && after.geometries === before.geometries && after.textures === before.textures && later < 5800 && later < sparks * 1.3 && after.voices <= 2)
  now = await rate(6); say(`and still ${now.fps.toFixed(0)} fps`, now.fps > 200)
  // The music at the first seam: how loud it is, four times a second, straight from the player.
  const heard = await page.evaluate(async () => { const a = window.act3, { stretch } = await import('/src/act3/timeline.js'); a.skip(stretch(1).at - 5 - a.time); if (a.time > stretch(1).at) a.score.start(stretch(1).at - 5); return a.score.listen(10) })
  const low = Math.min(...heard), high = Math.max(...heard)
  say(`the music across its seam: ${heard.map(v => (20 * Math.log10(v)).toFixed(0)).join(' ')} dB`, low > high * .25 && low > .01)
  const rest = await page.evaluate(async () => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 400)); const quiet = !window.act3.score.playing; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 400)); return [quiet, window.act3.score.playing] })
  say('a hidden tab rests, and goes on when it comes back', rest[0] && rest[1])
  await page.close()
} else if (mode === 'check') {
  const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) problems.push(what) }
  const page = await open(1440)
  const state = () => page.evaluate(() => { const a = window.act3; return { time: a.time, heard: a.score.clock, level: a.score.level, end: a.end, clip: a.sheep.clip, credit: document.getElementById('credit').textContent } })
  await page.waitForTimeout(3000)
  const early = await state()
  say(`the score plays along (${early.time.toFixed(2)} s seen, ${early.heard?.toFixed(2)} s heard)`, early.heard !== null && Math.abs(early.heard - early.time) < .15)
  say('both credits are on the page', early.credit.includes('Amberlight') && early.credit.includes('Soar'))
  await page.waitForFunction(() => window.act3.time > window.act3.end + 2, null, { timeout: 70000 })
  const words = () => page.evaluate(() => window.act3.showing())
  const written = await words()
  const late = await state()
  say(`it plays to the end in real time (${late.end.toFixed(1)} s) and stays together with the score`, Math.abs(late.heard - late.time) < .15 && late.level > .35)
  say('the sheep bounces', late.clip === 'cheer')
  const before = await page.evaluate(() => { window.lit = 0; const real = window.act3.fireworks.burst; window.act3.fireworks.burst = (...all) => { window.lit++; window.at = all[0]; return real(...all) }; return window.lit })
  await page.mouse.move(1000, 180); await page.mouse.click(1000, 180)
  const spot = await page.evaluate(() => { const a = window.act3; return { lit: window.lit, at: window.at } })
  say('a click launches a firework', before === 0 && spot.lit >= 1)
  await page.waitForFunction(() => window.act3.time > window.act3.arrive + 1.5, null, { timeout: 30000 })
  const left = await words(), when = await page.evaluate(() => window.act3.leave - window.act3.end)
  say(`${when.toFixed(1)} s after the last character all words go, and the last message stands alone`, Math.abs(when - 5) < .01 && written.words && !written.message && !left.words && left.message)
  say('it can be read out', (await page.textContent('#ending')).endsWith('欢迎来到 2027'))
  await page.mouse.move(300, 200); await page.evaluate(() => { window.lit = 0 }); await page.mouse.click(300, 200)
  say('and the sky still answers a click', await page.evaluate(() => window.lit > 0))
  await page.click('#sound'); await page.waitForTimeout(400)
  say('the mute button silences the score', (await state()).level < .02)
  await page.close()
}
await browser.close()
await server.close()
for (const problem of new Set(problems)) console.log('PROBLEM', problem)
if (problems.length) process.exitCode = 1
