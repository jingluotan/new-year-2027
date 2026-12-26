// node tests/review.js shots helix --large   2560 px JPGs of the first four turns in design/web-round-8
// node tests/review.js weave            every 0.3 s from the arrow to the leap, measured at 30 fps
// node tests/review.js approach         the first four seconds after the click at 0.2 s intervals
// node tests/review.js check            one full visit in a real browser, with a fake camera (--tall, --reduced)
// node tests/review.js tunnel           leap, tunnel and burst: a sheet with a picture every 0.2 s, plus how bright each frame is
//                                      (--tall: a phone held upright, --reduced: less motion)
// node tests/review.js fps              frame rate at 2560x1440
// Pictures are 1440 wide; --large makes them 2560 wide. Needs a build first. Add --out=folder to write somewhere else.
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { CONTACT, CUE, LEAP, MOUTH } from '../src/act2.js'

const [mode = 'shots', filter = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const folder = process.argv.find(a => a.startsWith('--out='))?.slice(6) ?? (mode === 'approach' ? 'design/web-round-9' : 'design/web-round-8')
const server = await preview({ preview: { port: 4327, strictPort: false }, logLevel: 'error' })
const url = server.resolvedUrls.local[0]
const launch = args => chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', ...args] })
const problems = []
async function open(browser, width, height, extra = '') {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: process.argv.includes('--reduced') ? 'reduce' : 'no-preference' })
  page.on('pageerror', error => problems.push(String(error)))
  page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !/404|ReadPixels|^[IW]\d{4} |^INFO: /.test(message.text())) problems.push(message.text()) })
  await page.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window); let frozen = false
    window.requestAnimationFrame = work => frozen ? 0 : next(work)
    window.freeze = () => { frozen = true }
  })
  await page.goto(`${url}?review=1${extra}`)
  await page.waitForFunction(() => window.film && document.body.classList.contains('ready'), null, { timeout: 30000 })
  return page
}
const skip = (page, seconds) => page.evaluate(s => window.film.skip(s), seconds)

// From here on the film only moves when skip() moves it, so every picture shows exactly the moment asked for.
const freeze = page => page.evaluate(() => window.freeze())
async function snap(page, path) {
  await page.waitForTimeout(1300)          // texts fade in by CSS, in real time
  await page.evaluate(() => window.film.draw())
  await page.screenshot({ path, type: 'jpeg', quality: 94 })
}
async function begin(page) {
  const { width, height } = page.viewportSize()
  await skip(page, await page.evaluate(() => window.film.CLEAR))
  await page.mouse.move(width * .36, height * .88)
  await page.mouse.click(width * .36, height * .88)
  await skip(page, await page.evaluate(() => window.film.TURN + window.film.HOLD) + .02)      // the words become the year; the stream runs when it has stood a moment
}
const ACT2 = {
  '5-arrow': 0, '6-departure': .9, '6-streams': 1.5, '6-orbit': 2.1, '6-turn': 2.7, '6-ring': 3.3,
  '6-coils': 3.9, '6-depth': 4.5, '6-vortex': 5.1, '6-mouth': 5.7, '7-takeoff': LEAP,
  '7-leap': LEAP + .45, '8-tunnel-1-mouth': MOUTH + .1, '8-tunnel-2': MOUTH + .8, '8-tunnel-3': MOUTH + 1.5, '8-tunnel-4-light': CONTACT - .35,
  '9-contact': CONTACT + .05, '9-burst-1': CONTACT + .15, '9-burst-peak': CONTACT + .45, '9-burst-2': CONTACT + .9,
  '9-settle': CONTACT + 1.65, '9-drift': CONTACT + 2.35, '9-fall': CONTACT + 3.4, '10-end': CONTACT + 5.55, '10-end-question': CONTACT + 6.6,
  '11-beginning-silver': CONTACT + 8.7, '11-beginning-gold': CONTACT + 11, '12-scatter': CONTACT + 12.7,
}
const ACT1 = { '2-stream-1': .55, '2-stream-2': 1.25, '2-stream-3': 1.8 }

if (mode === 'shots') {
  await mkdir(folder, { recursive: true })
  const browser = await launch([])
  const jobs = []
  for (const [width, height] of process.argv.includes('--large') ? [[2560, 1440]] : process.argv.includes('--tall') ? [[390, 844]] : [[1440, 810]]) {
    const wanted = name => filter === 'helix' ? [2.1, 2.7, 3.3, 3.9].includes(ACT2[name])
      : filter === 'weave' ? ACT2[name] <= LEAP : filter === 'passage' ? /^[6-9]-/.test(name) : `${name}-${width}`.includes(filter)
    const file = name => `${folder}/${name}-${width}.jpg`
    const job = (names, act) => {
      if (names.some(wanted)) jobs.push(async () => {
        const page = await open(browser, width, height, '&fixed=1')
        await freeze(page)
        await act(page, name => wanted(name) ? snap(page, file(name)) : null)
        await page.close()
      })
    }
    job(['1-opening', ...Object.keys(ACT1), '3-road'], async (page, shoot) => {
      await skip(page, 8); await shoot('1-opening')
      await begin(page)
      let at = 0
      for (const [name, time] of Object.entries(ACT1)) { await skip(page, time - at); at = time; await shoot(name) }
      await skip(page, 7.6); await page.evaluate(() => document.getElementById('hint').classList.remove('on')); await shoot('3-road')
    })
    job(['4-photo'], async (page, shoot) => {
      await begin(page); await skip(page, 33)
      const at = await page.evaluate(() => { const spot = window.film.events[2]; return [spot.x, spot.y] })
      await page.waitForTimeout(1200)
      await page.mouse.move(...at)
      await page.mouse.click(...at)
      for (let i = 0; i < 40; i++) { await skip(page, .05); await page.waitForTimeout(30) }
      await shoot('4-photo')
    })
    job(Object.keys(ACT2), async (page, shoot) => {
      await begin(page); await skip(page, 40)
      let at = 0
      for (const [name, time] of Object.entries(ACT2)) {
        if (time && !at) await page.evaluate(() => document.getElementById('arrow').click())
        if (time) await page.evaluate(t => window.film.skip(t - window.film.passage.clock - 1e-6), time)
        at = time
        await shoot(name)
      }
    })
  }
  // Three pages at a time keeps the graphics card responsive.
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()() }))
  await browser.close()
} else if (mode === 'tunnel' || mode === 'weave' || mode === 'approach') {
  await mkdir(folder, { recursive: true })
  const browser = await launch([]), tall = process.argv.includes('--tall'), page = await open(browser, tall ? 390 : 1440, tall ? 844 : 810, '&fixed=1')
  await freeze(page)
  await begin(page); await skip(page, 40)
  const weave = mode !== 'tunnel', from = weave ? 0 : LEAP - 1
  await page.evaluate(() => document.getElementById('arrow').click())
  // Sample by absolute time so rounding in skip() never adds up between pictures.
  const layout = tall ? [240, 540, weave ? 7 : 12] : [480, 270, 6]
  const { frames, sheet, trails } = await page.evaluate(([w, h, columns, count, stride, from, offset]) => {
    const canvas = document.getElementById('film'), small = document.createElement('canvas'), out = []
    const sheet = document.createElement('canvas'), pictures = sheet.getContext('2d')
    sheet.width = 2880; sheet.height = 1620
    pictures.fillStyle = '#060918'; pictures.fillRect(0, 0, sheet.width, sheet.height)
    const portrait = w < h, approach = from === 0
    const gallop = approach && stride === 6, interval = stride / 30 + ' s intervals'
    const motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Reduced motion' : 'Full motion'
    const text = (s, x, y, size, color) => {
      pictures.fillStyle = color; pictures.font = size + 'px sans-serif'; pictures.fillText(s, x, y)
    }
    if (approach && !portrait) {
      text('NEW YEAR 2027     /     ACT 2', 65, 85, 32, '#ffcf73')
      text(gallop ? 'The opening strides' : 'From lights to tunnel', 60, 189, 84, '#fff8e9')
      text('Time after the arrow click', 2050, 105, 44, '#fff8e9')
      text(motion + '     /     ' + interval, 2050, 178, 34, '#b2c3df')
    }
    pictures.font = w < h ? '17px sans-serif' : '22px sans-serif'; pictures.fillStyle = '#ffe9a0'
    small.width = 240; small.height = 135
    const ink = small.getContext('2d', { willReadFrequently: true })
    const trails = []
    const linear = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
    for (let i = 0; i < (count - 1) * stride + 1; i++) {
      window.film.skip(from + i / 30 - window.film.passage.clock - 1e-6); window.film.draw()
      ink.drawImage(canvas, 0, 0, 240, 135)
      const { data } = ink.getImageData(0, 0, 240, 135)
      let sum = 0, white = 0, blue = 0, dark = 0, bright = 0, gold = 0
      for (let p = 0; p < data.length; p += 4) {
        const r = data[p], g = data[p + 1], b = data[p + 2]
        const l = .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b)
        sum += l; if (Math.min(r, g, b) > 235) white++
        if (l < .08) { dark++; if (b > r) blue++ }
        // Count saturated amber through champagne, excluding the white core and pale neutrals.
        if (l > .12) { bright++; if (r >= g && g > b + 18 && r > b + 55) gold++ }
      }
      out.push({ after: window.film.passage.after, light: sum / (240 * 135), white: white / (240 * 135),
        night: blue / Math.max(1, dark), gold: gold / Math.max(1, bright) })
      if (i % stride === 0) {
        const frame = i / stride, row = Math.floor(frame / columns)
        const large = approach && !portrait && frame >= 18
        const x = (large ? (frame - 18) * 2 : frame % columns) * w + (approach && portrait ? 660 : 0)
        const y = (row + (approach && !portrait ? 1 : 0)) * h
        const height = Math.min(h, Math.round(w * canvas.height / canvas.width))
        pictures.drawImage(canvas, x, y, large ? 2 * w : w, large ? 2 * height : height)
        const label = Math.round((from + i / 30 - offset) * 10) / 10
        pictures.fillText(label.toFixed(1) + ' s', x + 14, y + (h > height ? h - 4 : 32))
        if (approach && portrait && frame % columns === columns - 1) {
          pictures.save()
          text('ACT 2     /     ' + motion, 46, y + 171, 26, '#ffcf73')
          text(['The lights leave', 'The trails circle', 'The tunnel opens'][row], 44, y + 252, 58, '#fff8e9')
          text(interval + ' after the click', 46, y + 320, 30, '#b2c3df')
          text('Detail at ' + label.toFixed(1) + ' s   →', 46, y + 410, 27, '#ffcf73')
          pictures.drawImage(canvas, 0, canvas.height * .14, canvas.width, canvas.width, 2340, y, 540, 540)
          pictures.restore()
        }
      }
      // Take away every source at 0.1, 1.5 and 4.2 s. Neither a separate ring nor
      // independently growing walls should remain when we hide the flying lights.
      if (approach && [3, 45, gallop ? 120 : 126].includes(i)) {
        const { tunnel } = window.film.passage
        const sample = () => {
          window.film.draw()
          ink.drawImage(canvas, 0, 0, 240, 135)
          return ink.getImageData(0, 0, 240, 135).data
        }
        const sources = tunnel.uniforms.uSources.value
        sources.forEach(p => { p.w += 20 })
        const delayed = sample()
        sources.forEach(p => { p.w -= 20 })
        tunnel.objects.forEach(o => { o.visible = false })
        const empty = sample()
        tunnel.objects.forEach(o => { o.visible = true })
        trails.push({ independent: delayed.some((c, j) => c !== empty[j]), visible: data.some((c, j) => c !== empty[j]) })
      }
    }
    return { frames: out, sheet: gallop ? sheet.toDataURL() : sheet.toDataURL('image/jpeg', .94), trails }
  }, [...layout, weave ? Math.round(LEAP / .3) + 1 : 36, mode === 'weave' ? 9 : 6, from, weave ? 0 : LEAP])
  const stem = mode === 'approach' ? '6-approach' : weave ? '6-weave' : '8-tunnel'
  const variant = (tall ? '-tall' : '') + (process.argv.includes('--reduced') ? '-reduced' : '')
  await writeFile(`${folder}/${stem}-sequence${variant}.${mode === 'approach' ? 'png' : 'jpg'}`, Buffer.from(sheet.split(',')[1], 'base64'))
  // A flash is a rise and a fall of at least a tenth of full brightness; three in a second is the limit for safe viewing.
  let turns = 0, low = frames[0].light, high = low, rising = true
  for (const { light } of frames) {
    if (rising) { if (light > high) high = light; else if (high - light > .1) { turns++; rising = false; low = light } }
    else if (light < low) low = light; else if (light - low > .1) { turns++; rising = true; high = light }
  }
  const step = Math.max(...frames.slice(1).map((f, i) => Math.abs(f.light - frames[i].light)))
  console.log(frames.filter((_, i) => i % 5 === 0).map(f => `${(f.after + (weave ? CONTACT : 0)).toFixed(2)}s ${(f.light * 100).toFixed(1)}%`).join('  '))
  const peak = Math.max(...frames.map(f => f.light)), white = Math.max(...frames.map(f => f.white))
  console.log({ peak: +peak.toFixed(3), largestStep: +step.toFixed(3), whiteShare: +white.toFixed(4), swings: turns })
  if (peak > .35 || white > .03 || step > .08 || turns > 2) problems.push('tunnel or burst: too bright, or it flickers')
  if (weave) {
    if (trails.some(t => t.independent)) problems.push('the tunnel appears without the flying particles')
    if (trails[0].visible || !trails[1].visible || !trails[2].visible) problems.push('expected an empty start, then trails and coils')
  } else {
    const night = Math.min(...frames.filter(f => f.after > .35 && f.after < 1.65).map(f => f.night))
    const gold = Math.min(...frames.filter(f => f.after > MOUTH - CONTACT && f.after < -.1).map(f => f.gold))
    console.log({ blueInShadows: +night.toFixed(2), goldInHighlights: +gold.toFixed(2) })
    if (night < .6) problems.push('the burst lost its night blue background')
    if (gold < .30) problems.push('the tunnel lost its gold highlights')
  }
  await browser.close()
} else if (mode === 'check') {
  const tall = process.argv.includes('--tall')
  const browser = await launch(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
  await Promise.all([(async () => {
    const page = await open(browser, tall ? 390 : 1440, tall ? 844 : 810, '&fixed=1'), road = 'visit'
    const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', road, what); if (!passed) problems.push(road + ': ' + what) }
    const state = () => page.evaluate(() => { const { line, horse, road } = window.film; return { started: line.started, shown: line.shown, held: line.held, clip: horse.clip, travel: road.uniforms.uTravel.value, open: !document.getElementById('viewer').hidden, words: document.getElementById('hint').classList.contains('on') ? document.getElementById('hint').textContent : '', opened: window.film.opened, arrow: !document.getElementById('arrow').disabled } })
    // The opening: black, then the point, then the words.
    const bright = () => page.evaluate(() => { const { film } = window, canvas = document.getElementById('film'), gl = canvas.getContext('webgl2'), px = new Uint8Array(canvas.width * canvas.height * 4); film.draw(); gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px); let most = 0, sum = 0; for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); most = Math.max(most, v); sum += v } return [most, sum * 4 / px.length] })
    const around = () => page.evaluate(() => ['nav', '#credit'].map(id => +getComputedStyle(document.querySelector(id)).opacity))
    await page.evaluate(() => { window.wait = window.requestAnimationFrame; window.requestAnimationFrame = () => 0 }); await page.waitForTimeout(60)
    const clock = await page.evaluate(() => window.film.dawn.clock)
    if (clock < .75) { await skip(page, .75 - clock); const [most] = await bright(); say('the film opens on a truly black screen: brightest pixel ' + most, most === 0) } else say('the film opens on a truly black screen (came too late to look)', false)
    say('without buttons', (await around()).every(v => v < .01))
    // The middle of the screen, where the words will stand: how bright, and how much of it is lit.
    const middle = () => page.evaluate(() => { const { film } = window, canvas = document.getElementById('film'), gl = canvas.getContext('webgl2'), w = canvas.width, h = canvas.height, px = new Uint8Array(w * h * 4); film.draw(); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
      let most = 0, left = w, right = 0, low = h, high = 0; const columns = new Array(100).fill(0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = Math.max(px[i], px[i + 1], px[i + 2]); most = Math.max(most, v); if (v > 150) { if (y > h * .36 && y < h * .64) { columns[Math.floor(x / w * 100)]++; left = Math.min(left, x); right = Math.max(right, x); low = Math.min(low, y); high = Math.max(high, y) } } }
      const full = columns.map((n, i) => n > h * .05 ? i : -1).filter(i => i >= 0)      // a star is no letter
      return { most, from: full[0] / 100, to: (full.at(-1) + 1) / 100, left: left / w, right: right / w, low: low / h, high: high / h } })
    await skip(page, await page.evaluate(() => window.film.BORN - .15 - window.film.dawn.clock)); const dot = await middle(), mean = (await bright())[1]
    say(`then one point of light in the middle, and nothing else: brightest ${dot.most}, mean ${mean.toFixed(3)}`, dot.most > 150 && mean < 4 && Math.abs((dot.left + dot.right) / 2 - .5) < .01 && Math.abs((dot.low + dot.high) / 2 - .5) < .01 && dot.right - dot.left < .06)
    await page.evaluate(() => { window.requestAnimationFrame = window.wait; window.film.resume() })
    await page.mouse.click(tall ? 195 : 700, 500)
    say('an early click does not leave the words', (await state()).opened === null)
    await skip(page, 1.15)
    say('it brings the words to their place', await page.evaluate(() => window.film.dawn.stands))
    await skip(page, 2.2); await page.waitForTimeout(1600)
    say('then the buttons are there', (await around()).every(v => v > .4))
    say('the page is called by its years', await page.title() === '2026 → 2027')
    say('the question is a button that can be read out', await page.getByRole('button', { name: '准备好新的一年了吗？' }).count() === 1)
    await skip(page, 60)
    say('the words wait as long as it takes', (await state()).opened === null && !(await state()).started)
    // One key, without having chosen anything, is one click.
    await page.evaluate(() => { window.requestAnimationFrame = () => 0 }); await page.waitForTimeout(60)
    const words = await middle()
    say(`they stand in the middle, ${((words.to - words.from) * 100).toFixed(0)} % of the screen wide`, Math.abs((words.from + words.to) / 2 - .5) < .025 && words.to - words.from > (tall ? .72 : .54) && words.to - words.from < (tall ? .92 : .66))
    await page.keyboard.press('Enter')
    say('one key opens the film, and the music starts', (await state()).opened !== null && await page.evaluate(() => !window.film.music.audio.paused))
    const turn = await page.evaluate(async () => { const { film } = window, canvas = document.getElementById('film'), gl = canvas.getContext('webgl2'), out = []; for (let i = 0; i < 18; i++) { film.skip(.1); film.draw(); const px = new Uint8Array(canvas.width * canvas.height * 4); gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px); let sum = 0; for (let k = 0; k < px.length; k += 4) sum += Math.max(px[k], px[k + 1], px[k + 2]); out.push(sum * 4 / px.length) } return out })
    say(`the words become the year without an empty moment: mean light ${Math.min(...turn).toFixed(1)} to ${Math.max(...turn).toFixed(1)}`, Math.min(...turn) > turn.at(-1) * .5 && Math.max(...turn) < turn.at(-1) * 2.2)
    await page.keyboard.press('Enter')
    say('the year stands, and waits for no second click', !(await state()).started && await page.evaluate(() => window.film.turn > window.film.TURN - .05))
    await skip(page, await page.evaluate(() => window.film.HOLD) + .1)
    say('then it leaves by itself', (await state()).started)
    await page.evaluate(() => { window.requestAnimationFrame = window.wait; window.film.resume() })
    await skip(page, 5)
    const early = await state()
    say('lights appear one by one', early.shown > 1 && early.shown < 14)
    const woken = await page.evaluate(() => {               // the next light: where it is and whether it can be clicked, from its first glimmer on
      const { film } = window, ages = film.lights?.uniforms.uAge.value ?? [], spot = film.events.find(s => ages[s.i] < 0), list = []
      while (ages[spot.i] < 0) film.skip(1 / 60)
      for (; ages[spot.i] < 2; film.skip(1 / 60)) list.push({ age: ages[spot.i], y: film.lights.uniforms.uHome.value[spot.i].y - film.lights.homes[spot.i].y, open: !spot.button.disabled })
      return list
    })
    say('a light wakes at its own place and can be clicked once it is lit', woken.length > 60 && woken.every(({ age, y, open }) => Math.abs(y) < .06 && open === age >= .8))
    const spot = await page.evaluate(() => { const s = window.film.events[0]; return [s.x, s.y] })
    await page.mouse.move(...spot); await page.mouse.click(...spot)
    if (process.argv.includes('--reduced')) {
      const caption = page.locator('#viewer .caption')
      await caption.waitFor({ state: 'visible' })
      await page.waitForFunction(() => getComputedStyle(document.querySelector('#viewer .caption')).opacity === '1', null, { timeout: 3000 })
      say('reduced motion shows the photo date and note', await caption.evaluate(el =>
        el.querySelector('time').textContent.length > 0 && el.querySelector('p').textContent === window.film.events[0].event.note))
    }
    await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
    await skip(page, 3)
    const held = await state()
    await skip(page, 12)
    const later = await state()
    say('an open photo holds the story', later.open && later.shown === held.shown)
    say('without a line of words', !later.words && !held.words && !early.words)
    say('the horse and the road keep running meanwhile', later.clip === 'run' && later.travel > held.travel + 40)
    await page.mouse.click(100, 400)
    await page.waitForFunction(() => document.getElementById('viewer').hidden)
    await skip(page, 40)
    const end = await state()
    say('closing resumes and every light stays', end.shown === 14 && end.clip === 'run' && end.travel > later.travel + 50)
    const blanks = await page.evaluate(() => window.film.spots.filter(s => !s.button).map(s => window.film.toScreen(s.i)))
    for (const [x, y] of blanks) await page.mouse.click(x, y)
    say('blank lights cannot be clicked', !(await state()).open)
    say('exactly six memories can be opened', await page.locator('.memory:enabled').count() === 6)
    await page.locator('.memory').nth(3).focus(); await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
    say('the open photo has a close button with a name', await page.getByRole('button', { name: await page.getAttribute('#close', 'aria-label') }).isVisible())
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.getElementById('viewer').hidden)
    say('keyboard opens and closes', true)
    await page.locator('.memory').nth(4).focus(); await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
    await page.click('#close')
    await page.waitForFunction(() => document.getElementById('viewer').hidden)
    say('the close button closes it', true)
    await page.evaluate(() => document.activeElement.blur())
    const lit = () => page.evaluate(() => { let most = 0; for (let k = 0; k < 24; k++) { window.film.skip(.15); most = Math.max(most, window.film.hover(1)) } return most })
    await page.mouse.move(tall ? 200 : 720, 8); await skip(page, 1); const still = await page.evaluate(() => window.film.hover(1))
    await skip(page, 4)
    say('after a few quiet seconds the next light breathes', still < .1 && await lit() > .4)

    // Act 2
    const arrow = () => page.evaluate(() => ({ ready: !document.getElementById('arrow').disabled, seen: window.film.passage.arrow, words: document.getElementById('hint').classList.contains('on'), label: document.getElementById('arrow').getAttribute('aria-label'), at: [window.film.passage.x, window.film.passage.y] }))
    await skip(page, 3)
    say('the arrow appears once everything has appeared', !early.arrow && (await arrow()).ready && !(await arrow()).words)
    say('and has a name for screen readers', (await arrow()).label === '继续往前走')
    const again = await page.evaluate(() => { const s = window.film.events[1]; return [s.x, s.y] })
    await page.mouse.click(...again)
    await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
    await skip(page, 1)
    say('points still open; the arrow is gone behind a photo', !(await arrow()).ready && (await arrow()).seen === 0)
    await page.mouse.click(100, 400)
    await page.waitForFunction(() => document.getElementById('viewer').hidden)
    await skip(page, 3)
    say('and comes back after it', (await arrow()).ready)
    await page.click('#sound')
    say('the mute button works', await page.evaluate(() => window.film.music.audio.muted) && await page.getAttribute('#sound', 'aria-pressed') === 'true')
    await page.click('#sound')
    say('the music plays', await page.evaluate(() => { const { audio } = window.film.music; return !audio.muted && !audio.paused && audio.currentTime > 0 && audio.volume > .5 }))
    say('the music credit is on the page', (await page.textContent('#credit')).includes('Scott Buckley'))
    await page.evaluate(() => { window.said = []; new MutationObserver(() => window.said.push(document.getElementById('ending').textContent)).observe(document.getElementById('ending'), { childList: true }); document.addEventListener('act3', () => { window.act3 = window.film.passage.after }) })
    await page.mouse.click(...(await arrow()).at)
    say('a click on the arrow starts act 2', await page.evaluate(() => window.film.passage.started))
    await skip(page, .5)
    await page.mouse.click(...again)
    say('no photo opens any more', !(await state()).open)
    await skip(page, 5.7)
    say('the horse leaps', (await state()).clip === 'leap')
    await skip(page, 1.8)
    say('and gallops on inside the tunnel', (await state()).clip === 'run' && await page.evaluate(() => !window.film.passage.touched && window.film.horse.mesh.visible))
    // Let the observer read each line, then sample black before act 3 takes over the renderer.
    for (const cue of [CUE.end, CUE.ask, CUE.line, (CUE.dark + CUE.act3) / 2]) {
      await page.evaluate(t => window.film.skip(t - window.film.passage.after), cue)
    }
    say('music and picture fade into the black', await page.evaluate(() => { window.film.draw(); return window.film.fade.value === 0 && window.film.music.audio.volume === 0 }))
    await skip(page, 1)
    const last = await page.evaluate(() => ({ said: window.said.filter(Boolean), act3: window.act3, act: document.body.dataset.act }))
    say('the three lines come in order', last.said.slice(0, 3).join('|') === '结束|结束？|不，这只是新的开始')
    say('act 3 gets its cue after the black', last.act === '3' && Math.abs(last.act3 - CUE.act3) < .1)
    await page.close()
  })(), (async () => {
    const page = await open(browser, tall ? 390 : 960, tall ? 844 : 540, '&fixed=1'), road = 'camera'
    const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', road, what); if (!passed) problems.push(what) }
    await page.click('#hand')
    await page.waitForFunction(() => document.getElementById('hint').textContent.includes('竖起食指'), null, { timeout: 12000 })
    await page.waitForTimeout(1500)
    say('frames are read without an error', !(await page.textContent('#hint')).includes('用不了'))
    say('camera and hand worker start', true)
    await page.click('#hand')
    say('camera stops', await page.getAttribute('#hand', 'aria-pressed') === 'false')
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no camera')) })
    await page.click('#hand')
    await page.waitForFunction(() => document.getElementById('hint').textContent.includes('用不了摄像头'))
    say('without a camera the mouse message appears', true)
    await page.close()
  })()])
  await browser.close()
} else {
  {
    const browser = await launch([])
    const page = await open(browser, 2560, 1440)
    const measure = seconds => page.evaluate(seconds => new Promise(done => {
      const times = []; let last, sum = 0
      requestAnimationFrame(function tick(now) {
        if (last) { times.push(now - last); sum += now - last }
        last = now
        if (sum < seconds * 1000) return requestAnimationFrame(tick)
        times.sort((a, b) => a - b)
        done({ fps: +(1000 * times.length / sum).toFixed(1), p99ms: +times[Math.floor(times.length * .99)].toFixed(1), worstMs: +times.at(-1).toFixed(1), scale: window.film.governor.scale, pixels: window.film.renderer.domElement.width + 'x' + window.film.renderer.domElement.height })
      })
    }), seconds)
    await page.waitForTimeout(1500); console.log('title page', await measure(3)); await page.mouse.click(900, 1200)
    console.log('title, year and stream', await measure(7))
    await skip(page, 40); await page.waitForTimeout(500)
    console.log('road', await measure(5))
    await page.evaluate(() => document.getElementById('arrow').click())
    console.log('vortex and leap', await measure(MOUTH))
    console.log('in the tunnel', await measure(CONTACT - MOUTH))
    console.log('burst', await measure(3))
    console.log('fall and words', await measure(9))
    await browser.close()
  }
}
await server.close()
if (problems.length) { console.log([...new Set(problems)].join('\n').slice(0, 3000)); process.exitCode = 1 }
