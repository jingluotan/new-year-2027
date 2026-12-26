import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { pick, plan } from '../src/act3/strokes.js'
import { F, FAR, HORIZON, LANTERNS, LOTUS, STAGES, W, picture } from '../src/act3/stage.js'
import { falling, rising } from '../src/fade.js'
import { BURST, COMES, CUE, RISE, SCORE, TIER, hopX, lampTime, level, writing } from '../src/act3/timeline.js'

const { medians } = JSON.parse(gunzipSync(readFileSync('public/fonts/hanzi-medians.bin')))
const sample = JSON.parse(readFileSync('public/story.json', 'utf8'))

test('every character of the sample cards has its strokes', () => {
  const text = [...sample.leftCard, ...sample.rightCard, sample.closingLine].join('')
  for (const char of text) if (/\p{Script=Han}/u.test(char)) assert.ok(medians[char], char)
})

test('single characters are cut out of the file as they are', () => {
  const all = gunzipSync(readFileSync('public/fonts/hanzi-medians.bin')).toString()
  assert.deepEqual(pick(all, '年，慢a'), { 年: medians.年, 慢: medians.慢 })
})

test('strokes are written one after the other and stay inside the glyph', () => {
  const { segments, time } = plan(medians['年'], { x: 100, y: 20, w: 60, h: 70 })
  segments.forEach(([x, y, , , t0, t1], i) => {
    assert.ok(t1 >= t0 && (!i || t0 >= segments[i - 1][5]))
    assert.ok(x >= 100 && x <= 160 && y >= 20 && y <= 90)
  })
  assert.ok(time > 2)
})

test('lamps and lanterns are scattered: no mirror image, no equal gaps, clear of the middle', () => {
  for (const [list, least] of [[LOTUS, .10], [LANTERNS, .25]]) {
    const screen = list.map(({ at }) => at[0] / (FAR - at[2]) * F / (W / 2))
    assert.ok(screen.every(x => Math.abs(x) > least))
    const left = list.filter(({ at }) => at[0] < 0), right = list.filter(({ at }) => at[0] > 0)
    for (const { at } of left) for (const other of right) assert.ok(Math.hypot(at[0] + other.at[0], at[2] - other.at[2], at[1] - other.at[1]) > .35, `${at} mirrors ${other.at}`)
  }
})

test('the score rises to the castle without a jump, and is festive but not loud', () => {
  // Loudest 3 seconds in LUFS, measured: 'Soar' in its big part -10.9, 'Amberlight' as a visitor hears it -17.6 (arrow at 45 s).
  const db = gain => 20 * Math.log10(gain), big = t => db(level(t)) - 10.9
  for (let t = BURST; t < 600; t += .5) assert.ok(big(t) <= -17.6 + 2, `${t} s: ${big(t).toFixed(1)} LUFS`)
  assert.ok(big(BURST) - big(4) > 2 && big(BURST) - big(4) < 6, 'gentle under the sheep, a rise up to the burst')
  assert.ok(big(200) < big(BURST) - 1.5 && big(200) > big(BURST) - 4, 'the endless part settles a little lower')
})

test('after its fade in the score never sinks by our doing', () => {
  // Only the settling of the endless show may go down: less than a tenth of a dB in a second, 2.2 dB in all, and not before the words are written.
  const db = t => 20 * Math.log10(level(t) * rising(t / COMES))
  let top = -Infinity
  for (let t = .1; t < 3600; t += t < 100 ? .01 : 1) {
    const now = db(t), before = db(t - .1); top = Math.max(top, now)
    assert.ok(now >= before - (t > 40 ? .01 : 1e-9), `${t.toFixed(2)} s: ${((now - before) * 10).toFixed(2)} dB in a second`)
    assert.ok(now > top - 2.2)
  }
})

test('a fade is even for the ear and ends without a step', () => {
  const db = gain => 20 * Math.log10(gain)
  assert.deepEqual([falling(0), falling(1), rising(0), rising(1)], [1, 0, 0, 1])
  for (let i = 1; i < 8; i++) { const x = i / 10; assert.ok(Math.abs(db(falling(x)) - db(falling(x + .1)) - 2.4) < .01); assert.ok(Math.abs(db(rising(x + .2)) - db(rising(x + .1)) - 2.4) < .01) }
  assert.ok(falling(.999) < .001 && rising(.001) < .001)
})

test('the shots follow each other and the peaks sit on the accents of the score', () => {
  const order = [CUE.form, CUE.formed, CUE.scratch, CUE.left, CUE.right, CUE.middle, CUE.crouch, CUE.arms, RISE, ...TIER, CUE.dark, BURST, CUE.lamps, CUE.lampsEnd, CUE.pairs, CUE.crown, CUE.title, CUE.closing, CUE.words]
  order.forEach((time, i) => assert.ok(!i || time > order[i - 1], `${i}`))
  assert.ok(Math.abs(SCORE + BURST - 100.22) < 1e-9)
  assert.ok(hopX(5.6) < -.99 && hopX(7) > .99 && Math.abs(hopX(9)) < .01)
  const far = [...LOTUS, ...LANTERNS].sort((a, b) => a.at[2] - b.at[2]), third = Math.floor(far.length / 3), mean = list => list.reduce((sum, home) => sum + home.when, 0) / list.length
  assert.ok(mean(far.slice(0, third)) < mean(far.slice(-third)) - 1)
  assert.ok(far.every(home => home.when > BURST + 1 && home.when < CUE.pairs))
  assert.ok(lampTime(100, .5) < lampTime(10, .5))
})

test('a full card is written in a few seconds, an empty side takes none', () => {
  const full = writing(Array(6).fill(60), Array(6).fill(60)), half = writing([], [20, 20])
  assert.ok(full.end - CUE.words < 15)
  assert.equal(half.lines.length, 2)
  assert.equal(half.end, half.lines[1][0] + half.lines[1][1], 'the end is the last stroke, without a pause after it')
  assert.equal(half.lines[0][0], CUE.words)
  assert.equal(writing([], []).end, CUE.words)
})

test('the words stay five seconds, then they go, and one message is left', async () => {
  const { farewell } = await import('../src/act3/timeline.js'), { message } = await import('../src/act3/layout.js')
  const { leave, gather, arrive } = farewell(50)
  assert.ok(leave === 55 && gather > leave && gather < leave + 2 && arrive > gather + 2 && arrive < leave + 6)
  const story = { year: '2026', welcome: '欢迎来到' }
  for (const [stage, aspect] of [['wide', 16 / 9], ['upright', 390 / 844]]) {
    const { line, year } = message(story, stage), { height, horizon, focal } = picture(aspect), half = Math.min(1280, height * aspect / 2), { sheep, salute } = STAGES[stage]
    assert.equal(year.text, '2027')
    assert.ok(line.size * 2.7 < year.high && line.y < year.bottom - year.high, 'the line is smaller and stands above the figures')
    assert.ok(year.wide / 2 < half - 40, 'inside the screen')
    const top = HORIZON - (1.62 - 1.6) * focal / (FAR - sheep[2] - 4.9 * (stage === 'upright')), middle = (line.y - line.size + year.bottom) / 2, screen = HORIZON + (horizon * height) / 2
    assert.ok(year.bottom < top, `clear of the sheep ${year.bottom} ${top}`)
    assert.ok(Math.abs(middle - screen) < height * .11, `in the middle of the screen ${middle} ${screen}`)
    for (const [x, y, r] of salute) assert.ok(r > 260 || Math.hypot(Math.max(Math.abs(x) - year.wide / 2, 0), Math.max(line.y - line.size - y, 0, y - year.bottom)) > r * .8, `the salute leaves room for it ${stage} ${x} ${y}`)
  }
  assert.ok(message({ ...story, welcome: '愿你平安喜乐地走进新的一年呀' }, 'upright').line.size * 14 * 1.3 <= 1001, 'a long line gets smaller')
  assert.equal(message({ year: '2026' }).line.text, '')
})

test('on an upright screen lamps, lanterns and words stay inside the picture, clear of the middle', () => {
  const { lotus, lanterns, sheep } = STAGES.upright, aspect = 390 / 844, { height, focal } = picture(aspect), half = height * aspect / 2
  for (const { at } of [...lotus, ...lanterns]) {
    const x = at[0] / (FAR - at[2]) * focal
    assert.ok(Math.abs(x) < half && Math.abs(x) > 150, `${x}`)
  }
  assert.ok(sheep[2] > STAGES.wide.sheep[2])
})
test('both cards share size and distance; wide: centred at one height; upright: left above right, nothing below 14 px', async () => {
  const { layout } = await import('../src/act3/layout.js'), lines = n => Array(n).fill('有空一起吃火锅吧'), px = 844 / picture(390 / 844).height
  for (const [a, b] of [[3, 4], [1, 6], [6, 6], [0, 3], [2, 5], [4, 4]]) for (const stage of ['wide', 'upright']) {
    const { left, right, closing, title } = layout({ year: '2026', leftCard: lines(a), rightCard: lines(b), closingLine: '今年辛苦了' }, stage), gaps = side => side.slice(1).map((line, i) => line.y - side[i].y)
    assert.ok(new Set([...gaps(left), ...gaps(right)].map(v => v.toFixed(3))).size <= 1)
    assert.ok(new Set([...left, ...right].map(line => line.size)).size <= 1)
    const middle = side => (side[0].y + side.at(-1).y) / 2
    if (stage === 'wide') { if (a && b) assert.ok(Math.abs(middle(left) - middle(right)) < .01) } else {
      if (a && b) assert.ok(left.at(-1).y + left[0].size < right[0].y)
      for (const line of [...left, ...right, closing, title]) assert.ok(line.size * px >= 14, `${line.size * px}`)
    }
  }
})

// Four hours of the endless show, on a wide screen, on a phone held upright and with less motion.
const { COLORS, KINDS, createShow, seen } = await import('../src/act3/show.js'), { randomSource } = await import('../src/random.js')
const WORDS = { wide: [[140, 630, 200, 560], [1880, 2480, 200, 560]], upright: [[740, 1300, -410, -110], [1160, 1820, 0, 280]] }
const MESSAGE = { wide: [[716, 1844, 284, 876]], upright: [[776, 1784, 150, 694]] }
function watch(o, hours = 4) {
  const show = createShow({ start: 50, random: randomSource(o.seed ?? 3), zones: WORDS[o.kind ?? 'wide'], ...o }), list = []
  while (!list.length || list.at(-1).birth < 50 + hours * 3600) list.push(show.next())
  return { list, show }
}
test('the show never stops: four to six large fireworks, never fewer than three, and a salvo of seven or more every 8 to 12 s', () => {
  const { list } = watch({}), burning = t => list.filter(f => f.birth <= t && t < f.ends && f.large).length
  list.forEach((f, i) => assert.ok(!i || f.birth >= list[i - 1].birth, 'in the order of time'))
  const salvos = list.filter(f => f.salvo).map(f => f.birth)
  assert.ok(salvos.every(at => list.filter(f => f.birth >= at && f.birth < at + 2.4 && f.large).length >= 7), 'seven at least')
  const gaps = salvos.slice(1).map((at, i) => at - salvos[i])
  assert.ok(Math.min(...gaps) > 7.5 && Math.max(...gaps) < 14, `${Math.min(...gaps)} ${Math.max(...gaps)}`)
  const early = list.filter(f => f.birth < 2000)
  let calm = 0, all = 0
  for (let t = 60; t < 1900; t += .25) {
    const now = early.filter(f => f.birth <= t && t < f.ends && f.large).length
    assert.ok(now >= 3 && now <= 15, `${now} at ${t}`)
    all++; if (now >= 4) calm++
  }
  assert.ok(calm / all > .9, `${calm / all}`)
  assert.ok(burning(14000) >= 3)
})
test('around the last message the sky stays as rich', () => {
  const { list } = watch({ zones: MESSAGE.wide }, .5)
  let calm = 0, all = 0
  for (let t = 60; t < 1700; t += .25) { all++; if (list.filter(f => f.birth <= t && t < f.ends && f.large).length >= 3) calm++ }
  assert.ok(calm / all > .97, `${calm / all}`)
})
test('it does not repeat: kinds, places and colours change, red, gold and pink lead, a heart now and then', () => {
  const { list, show } = watch({}), other = watch({ seed: 4 }).list, share = name => list.filter(f => f.color === name).length / list.length
  assert.ok(share('gold') + share('red') + share('rose') > .72 && share('jade') > .02 && share('violet') > .02)
  for (const kind in KINDS) assert.ok(list.some(f => f.kind === kind), kind)
  const hearts = list.filter(f => f.kind === 'heart').map(f => f.birth), gaps = hearts.slice(1).map((at, i) => at - hearts[i])
  assert.ok(Math.min(...gaps) > 20 && Math.max(...gaps) < 75, `${Math.min(...gaps)} ${Math.max(...gaps)}`)
  const name = f => f.kind + f.color + f.second + Math.round(f.at[0] / 6) + Math.round(f.at[1] / 6), seenBefore = new Set()
  for (let i = 0; i + 4 < list.length; i++) { const five = list.slice(i, i + 5).map(name).join(); assert.ok(!seenBefore.has(five), 'five in a row came back'); seenBefore.add(five) }
  assert.notDeepEqual(list.slice(0, 20).map(name), other.slice(0, 20).map(name))
  assert.ok(show.size < 40, 'it remembers no more than a few')
})
test('nothing opens over the words or over the edge, on any screen; less motion is calm', () => {
  for (const o of [{}, { kind: 'upright', aspect: 390 / 844 }, { aspect: 4 / 3 }, { calm: true }, { rich: .5 }, { zones: MESSAGE.wide }, { zones: MESSAGE.upright, kind: 'upright', aspect: 390 / 844 }]) {
    const { list } = watch(o, .5)
    for (const f of list) {
      const { x, y, r } = seen(f, o.kind)
      assert.ok(Object.hasOwn(COLORS, f.color) && r > 10)
      for (const [left, right, top, bottom] of o.zones ?? WORDS[o.kind ?? 'wide']) assert.ok(Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) > r, `${f.kind} over the words`)
    }
    if (o.calm) for (let t = 80; t < 1700; t += .5) assert.ok(list.filter(f => f.birth <= t && t < f.ends).length <= 2)
  }
})
test('no room for any firework: the show pauses instead of searching without end, and goes on as soon as there is room', () => {
  for (const calm of [true, false]) for (const seed of [1, 2, 3]) {
    const show = createShow({ start: 0, random: randomSource(seed), calm, zones: [[-9999, 9999, -9999, 9999]] })
    let last = 0
    const step = () => { const f = show.next(); assert.ok(f.birth >= last, 'in the order of time'); last = f.birth; return f }
    for (let i = 0; i < 300; i++) { const { kind } = step(); assert.equal(kind, 'pause') }
    assert.ok(last > 60 && show.size < 40, 'time goes on')
    show.set({ zones: WORDS.wide })
    const room = last, first = Array.from({ length: 40 }, step)
    assert.ok(first.find(f => f.kind !== 'pause').birth < room + 4, 'soon after there is room')
    assert.ok(first.slice(5).every(f => f.kind !== 'pause'))
  }
})
test('Soar never ends: the stretches follow each other without a gap and stay inside the even part of the track', async () => {
  const { BEAT, FADE, stretch, stretchAt } = await import('../src/act3/timeline.js')
  for (let n = 1; n < 400; n++) {
    const before = stretch(n - 1), { at, from, until } = stretch(n), left = before.from + before.until - before.at
    assert.ok(Math.abs(at - before.until) < 1e-6 && until - at > 25)
    assert.ok(Math.abs((left - from) / BEAT - Math.round((left - from) / BEAT)) < 1e-6, 'the beat goes on')
    assert.ok(from > 96 && from + until - at + FADE / 2 < 153, 'before 96 s and after 153 s the track is softer')
    assert.equal(stretchAt(at + .01), n); assert.equal(stretchAt(until - .01), n)
  }
})

// The shell on its way up, by the same formula as in the shader.
const { CLIMB, climb } = await import('../src/act3/fireworks.js')
test('a shell climbs to its height, slows down there and is dark for a moment; no two climb side by side', () => {
  const random = randomSource(8), leans = [], starts = []
  for (let i = 0; i < 400; i++) {
    const to = [-60 + 120 * random(), 22 + 60 * random(), -60 - 40 * random()], { from, speed, long, dark, drag: k, fall } = climb(to, random)
    const at = t => { const e = (1 - Math.exp(-k * t)) / k; return [from[0] + speed[0] * e, from[1] + speed[1] * e - fall / k * (t - e)] }, end = at(long)
    assert.ok(Math.hypot(end[0] - to[0], end[1] - to[1]) < .01, 'it arrives where it opens')
    const first = at(.1)[1] - at(0)[1], last = at(long)[1] - at(long - .1)[1]
    assert.ok(last > 0 && last < first * .3, `it slows down ${first} ${last}`)
    assert.ok(from[1] < 3 && long <= CLIMB && long > .9 && dark > .1 && dark < .3)
    leans.push((to[0] - from[0]) / (to[1] - from[1])); starts.push(long)
  }
  const spread = list => { const mean = list.reduce((a, b) => a + b) / list.length; return Math.sqrt(list.reduce((sum, v) => sum + (v - mean) ** 2, 0) / list.length) }
  assert.ok(spread(leans) > .08 && spread(starts) > .15, `${spread(leans)} ${spread(starts)}`)
})

test('while the words are written only two or three small ones burn far away, then the show grows', () => {
  for (const seed of [1, 2, 3, 4]) {
    const loud = 60, show = createShow({ start: 48, loud, random: randomSource(seed), zones: WORDS.wide }), list = []
    for (let f = show.next(); f.birth < loud + 60; f = show.next()) if (f.kind !== 'pause') list.push(f)
    const quiet = list.filter(f => f.birth < loud), alight = t => list.filter(f => f.birth <= t && t < f.birth + KINDS[f.kind].seen).length
    assert.ok(quiet.every(f => f.kind === 'distant'))
    for (let t = 51; t < loud; t += .1) assert.ok(alight(t) >= 1 && alight(t) <= 3, `${alight(t)} at ${t}`)
    const large = (from, to) => list.filter(f => f.large && f.birth >= from && f.birth < to).length
    assert.ok(large(loud, loud + 3) < large(loud + 12, loud + 15) && large(loud, loud + 3) > 0)
  }
})

test('the giant firework is whole inside the picture and clear of the lake', () => {
  const [, y, radius] = STAGES.wide.grand
  assert.ok(y - radius > 0 && y + radius < 890)
  for (const [x, y, radius] of STAGES.wide.crown) assert.ok(y - radius > 0 && y + radius < 890 && Math.abs(x) + radius < 1290)
})
