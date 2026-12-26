import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Fold } from '../src/fold.js'
import { PerspectiveCamera, Vector3 } from 'three'
import { roadPath } from '../src/road.js'
import { OUTLINE, boxes, clash, placeBlanks, placeEvents, roadView, starChart } from '../src/layout.js'
import { even, outline } from '../src/outline.js'
import { DURATION, FRAME, PhotoFlight, photoFrame, photoSize } from '../src/photo-flight.js'
import { Governor, chooseTier } from '../src/quality.js'
import { creditOf, formatDate, readStory } from '../src/story.js'
import { askPlaces, breakLine, creditFont, signPlace } from '../src/title.js'
import { ARC, BLACK, BORN, CLEAR, Dawn, HASTE, HOLD, POINT, RUN, STANDS, TURN, Timeline, revealOrder, runningDate } from '../src/timeline.js'

const story = readStory(JSON.parse(readFileSync('public/story.json', 'utf8')))

test('the story file is Chinese, matches the approved copy and points at real photos', () => {
  assert.equal(story.events.length, 6)
  for (const text of Object.values(story.texts)) assert.match(text, /[一-鿿]/)
  assert.deepEqual(story.events.map(({ date, note }) => [date, note]), [
    ['2026-02-14', '楼下那家面馆终于开门了'], ['2026-04-06', '傍晚的风吹来，春天真到了'],
    ['2026-06-19', '搬完箱子，坐在空屋里喝水'], ['2026-08-11', '没带伞，躲在屋檐下聊透了'],
    ['2026-10-03', '第一次做饭，咸了但吃光了'], ['2026-12-20', '天冷下来，又凑在一桌吃饭'],
  ])
  assert.deepEqual([story.question, story.producer, story.credit], ['准备好新的一年了吗？', 'jingluoyun', 'jingluoyun 出品'])
  assert.equal(story.welcome, '欢迎来到')
  for (const gone of ['opening', 'memoryPoint', 'photoOpen', 'arrow']) assert.ok(!(gone in story.texts), gone + ' is no longer said')
  assert.deepEqual(story.ending, ['结束', '结束？', '不，这只是新的开始'])
  assert.ok(readFileSync('docs/credits.md', 'utf8').includes(story.music.credit), 'the music credit is the licensed line')
  assert.ok(existsSync('public/' + story.music.file))
  const credits = readFileSync('docs/credits.md', 'utf8')
  for (const { photo } of story.events) {
    assert.ok(existsSync('public/' + photo), photo)
    assert.ok(credits.includes(photo.split('/').pop()), photo + ' has no credit')
  }
  assert.equal(formatDate('2026-02-04'), '2026年2月4日')
})

test('the opening is short: year, stream, horse, first light', () => {
  assert.ok(ARC <= 2.6)
  const line = new Timeline(revealOrder(6, 8).map(item => item.time))
  line.start()
  let time = 0
  while (!line.update(1 / 60)) time += 1 / 60
  assert.ok(time >= ARC && time <= ARC + .2, 'the first light rises ' + time)
})

test('lights arrive one by one, wait while a photo is open and are never lost', () => {
  const line = new Timeline(revealOrder(6, 8).map(item => item.time))
  let before = line.update(60)
  assert.equal(before, 0, 'nothing appears before the click')
  line.start()
  for (let i = 0; i < 1000; i++) {
    const shown = line.update(1 / 60)
    assert.ok(shown - before === 0 || shown - before === 1)
    before = shown
  }
  assert.ok(before > 2)
  line.held = true
  for (let i = 0; i < 1000; i++) assert.equal(line.update(1 / 60), before)
  line.held = false
  for (let i = 0; i < 3000; i++) line.update(1 / 60)
  assert.equal(line.shown, 14)
})

test('the date runs through digits and then stands, from left to right', () => {
  const day = '10月23日'
  assert.equal(runningDate(day, RUN), day)
  for (let age = 0; age < RUN; age += .03) assert.match(runningDate(day, age), /^\d\d月\d\d日$/)
  assert.notEqual(runningDate(day, .05), day)
  assert.ok(runningDate(day, RUN * .7).startsWith('10月') , 'from left to right')
})

test('every event and blank light is revealed exactly once', () => {
  const order = revealOrder(6, 8)
  assert.equal(order.length, 14)
  for (let events = 1; events <= 10; events++) {
    const times = revealOrder(events, 8).map(item => item.time)
    assert.ok(times.every((time, i) => time >= 0 && time < 10 && (!i || time >= times[i - 1])), 'all of them within ten seconds')
  }
  assert.equal(new Set(order.map(item => item.event ?? 'b' + item.blank)).size, 14)
})

const SCREENS = [[1440, 810], [1440, 900], [2560, 1440], [1280, 720], [1920, 1080], [1024, 768], [900, 720], [800, 1000], [430, 932], [390, 844], [360, 740], [844, 390]]
const path = roadPath()
// The camera of act 1, as main.js places it.
function cameraFor(width, height) {
  const aspect = width / height, wide = aspect >= 1.2, x = wide ? 0 : -1.5
  const camera = new PerspectiveCamera(wide ? 34 : 46, aspect, .1, 400)
  camera.position.set(x, 1.95, wide ? 8.2 * Math.max(1, 1.62 / aspect) : 9.4)
  camera.lookAt(x, 1.34, 0)
  camera.updateMatrixWorld()
  return camera
}
// Every window with one to ten events, notes of 10 to 13 characters.
const LAYOUTS = SCREENS.flatMap(([width, height]) => {
  const camera = cameraFor(width, height), view = roadView(path, camera, width, height)
  return Array.from({ length: 20 }, (_, k) => {
    // First notes of the usual length, then the longest the studio takes.
    const i = k % 10, long = k > 9
    const lengths = Array.from({ length: i + 1 }, (_, k) => long ? 18 : [11, 12, 12, 12, 13, 12, 10, 12, 11, 13][k])
    const events = placeEvents(lengths, view), blanks = placeBlanks(8, events, view).filter(blank => !blank.hidden)
    return { name: `${width}x${height}, ${i + 1} ${long ? 'long ' : ''}events`, long, width, height, camera, view, events, blanks }
  })
})
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

test('one to ten notes, and the blank lights, never overlap or leave the window', () => {
  for (const { name, width, height, view, events, blanks } of LAYOUTS) {
    const all = [...events, ...blanks].map(point => boxes(point, view))
    all.forEach((rects, i) => {
      for (const rect of rects) assert.ok(rect.left >= 0 && rect.right <= width && rect.top >= 0 && rect.bottom < (width < 600 ? height - 98 : height * .92), `${name}: ${i} is cut off`)
      all.slice(i + 1).forEach((others, j) => assert.ok(events[0].alone ? !clash(rects, others, true, 0) : rects.every(a => others.every(b => apart(a, b))), `${name}: ${i} meets ${i + j + 1}`))
    })
  }
})

test('no light, glow, dust or note touches the outline of the road', () => {
  for (const { name, width, height, camera, view, events, blanks } of LAYOUTS) {
    // Measured here once more, point by point: the strands and the dense dust end 1.9 m from the middle.
    const surface = []
    for (let i = 0; i <= 900; i++) {
      const p = path.curve.getPointAt(i / 900), t = path.curve.getTangentAt(i / 900)
      for (let lane = -OUTLINE; lane <= OUTLINE + .01; lane += OUTLINE / 4) {
        const q = new Vector3(p.x - t.z * lane, 0, p.z + t.x * lane)
        if (camera.position.z - q.z < 1) continue
        q.project(camera)
        surface.push([(q.x + 1) / 2 * width, (1 - q.y) / 2 * height])
      }
    }
    for (const point of [...events, ...blanks]) for (const rect of boxes(point, view)) {
      const hit = surface.find(([x, y]) => x > rect.left - 3 && x < rect.right + 3 && y > rect.top - 3 && y < rect.bottom + 3)
      assert.ok(!hit, `${name}: something touches the road at ${hit?.map(Math.round)}`)
    }
    if (events.length > 4) assert.ok(events.some(point => point.below) && events.some(point => !point.below), name + ': lights on both sides')
  }
})

test('the star chart: whole arcs between neighbours on one side, never on the road, a note, a light or the horse, never crossing', () => {
  for (const { name, width, height, view, events, long } of LAYOUTS) {
    const rects = events.map(point => boxes(point, view)), inside = (x, y, { left, right, top, bottom }) => x > left - 3 && x < right + 3 && y > top - 3 && y < bottom + 3
    const chart = starChart(events, view)
    chart.forEach(({ from, to, line }, i) => {
      assert.ok(to > from && events[from].below === events[to].below && !events.slice(from + 1, to).some(point => point.below === events[from].below), name + ': neighbours on one side')
      const place = p => [p.x * width, p.y * height], steps = line.slice(1).map((p, k) => Math.hypot(place(p)[0] - place(line[k])[0], place(p)[1] - place(line[k])[1]))
      assert.ok(Math.max(...steps) < Math.min(width, height) * .04 + 8, name + ': no gap')
      for (const [end, light] of [[line[0], from], [line.at(-1), to]]) { const [x, y] = place(end); assert.ok(Math.hypot(x - events[light].x * width, y - events[light].y * height) < rects[light][0].right - rects[light][0].left + 20, name + ': it reaches its light') }
      for (const p of line) {
        const [px, py] = place(p), [high, low] = view.edges(px, px)
        assert.ok(!(py > high - 3 && py < low + 3), name + ': on the road')
        for (const [, note] of rects) assert.ok(!inside(px, py, note), name + ': on a note')
        rects.forEach(([glow], k) => assert.ok(k === from || k === to || !inside(px, py, glow), name + ': on a light'))
        assert.ok(!inside(px, py, view.horse) && p.depth > 0, name)
      }
      for (const other of chart.slice(i + 1)) if (other.from !== to) assert.ok(line.every(p => other.line.every(q => Math.hypot((p.x - q.x) * width, (p.y - q.y) * height) > .5)), name + ': arcs meet')
    })
    if (width >= 1280 && events.length === 6 && !long) assert.ok(chart.length >= 2, `${name}: ${chart.length} arcs`)
  }
})

test('the outline of a drawing is found as closed loops, holes too', () => {
  const size = 40, value = Float32Array.from({ length: size * size }, (_, i) => { const r = Math.hypot(i % size - 20, Math.floor(i / size) - 20); return r < 15 && r > 7 ? 1 : 0 })
  const loops = outline(value, size, size).map(loop => even(loop, 2))
  assert.equal(loops.length, 2)
  const radii = loops.map(({ points }) => points.map(([x, y]) => Math.hypot(x - 20, y - 20))).sort((a, b) => b[0] - a[0])
  assert.ok(radii[0].every(r => Math.abs(r - 14.6) < 1.1) && radii[1].every(r => Math.abs(r - 7) < 1.1))
})

test('size follows depth: readable everywhere, neighbours differ', () => {
  for (const { name, width, height, events, long } of LAYOUTS) {
    for (const { size } of events) assert.ok(size >= 12, name + ': too small to read')
    if (width >= 800 && height >= 600) assert.ok(events.every(point => !point.alone), name + ': there is room for every note')
    for (const { size, depth } of events) if (width >= 1440 && !long) assert.ok(size >= 14 && (events.length > 6 || depth > 17 || size >= 16), name)
    if (width >= 1280 && !long) events.slice(1).forEach((point, i) => {
      const ratio = point.depth / events[i].depth
      assert.ok(Math.max(ratio, 1 / ratio) > 1.12, `${name}: ${i} and ${i + 1} are equally far`)
    })
  }
})

// A hand seen from the front, 480 px high frame; `fold` bends the index finger only.
function hand(fold, x = .5) {
  const points = Array.from({ length: 21 }, () => ({ x, y: .5, z: 0 }))
  points[0] = { x, y: .8, z: 0 }
  points[5] = { x, y: .6, z: 0 }
  points[9] = { x: x - .02, y: .6, z: 0 }
  points[6] = { x, y: .5, z: 0 }
  points[7] = fold ? { x: x + .01, y: .56, z: 0 } : { x, y: .45, z: 0 }
  points[8] = fold ? { x: x + .01, y: .62, z: 0 } : { x, y: .4, z: 0 }
  return points
}

test('one fold is one click, at the place pointed at', () => {
  const fold = new Fold()
  fold.reset()
  let time = 0, clicks = 0, last
  const feed = (pose, frames) => {
    for (let i = 0; i < frames; i++) {
      const result = fold.sample(pose, time += 33)
      if (result?.click) { clicks++; assert.deepEqual([result.x, result.y], [last.x, last.y]) }
      else if (result) last = result
    }
  }
  feed(hand(true), 10)
  assert.equal(clicks, 0, 'a closed hand entering the frame does nothing')
  feed(hand(false), 6)
  assert.ok(Math.abs(last.x - .5) < .01)
  feed(hand(true), 20)
  assert.equal(clicks, 1)
  feed(hand(false), 6)
  feed(hand(true), 4)
  assert.equal(clicks, 2)
  feed(hand(false), 6)
  feed(undefined, 3)
  feed(hand(true), 6)
  assert.equal(clicks, 2, 'a lost hand never clicks')
})

test('a photo opens, stays, and returns to its light', () => {
  const flight = new PhotoFlight()
  const orb = { x: 10, y: 20, scale: .2, tilt: 0, opacity: 1 }
  flight.open(orb, 0)
  assert.equal(flight.sample(0, orb).amount, 0)
  assert.equal(flight.sample(DURATION, orb).amount, 1)
  flight.close(1000)
  assert.equal(flight.sample(1000 + DURATION, orb).amount, 0)
  assert.equal(flight.phase, 'closed')
  for (const [w, h] of [[2560, 1440], [1440, 810], [390, 844]]) {
    const size = photoSize(w, h, 1.5), at = amount => photoFrame({ orb, amount }, size)
    assert.ok(at(0).x === orb.x && at(1).x === size.x && at(1).width === size.width && at(1).scan === 1)
    // First the marks, then the scan from top to bottom, never backwards, in about 0.6 s.
    assert.ok(at(FRAME).scan === 0 && at(FRAME).frame === 1 && Math.abs(DURATION * (1 - FRAME) - 600) < 40)
    for (let a = FRAME; a < 1; a += .02) assert.ok(at(a + .02).scan > at(a).scan)
    assert.ok(size.x - size.width / 2 > 0 && size.x + size.width / 2 < w)
    assert.ok(size.y - size.height / 2 > 0 && size.y + size.height / 2 < h - 80)
  }
})

test('weak devices get fewer particles and slow frames reduce them further', () => {
  assert.equal(chooseTier({ mobile: false }), 0)
  assert.equal(chooseTier({ mobile: true, cores: 4 }), 2)
  const governor = new Governor()
  for (let i = 0; i < 600; i++) assert.ok(!governor.frame(16.7))
  let steps = 0
  for (let i = 0; i < 3000; i++) if (governor.frame(33)) steps++
  assert.ok(steps > 1 && governor.scale >= .3)
})

test('the opening: black, the point, the words after about three and a half seconds, then the buttons; after the click the year', () => {
  assert.ok(BLACK >= .8 && POINT === BLACK && BORN > POINT + .7 && STANDS >= 3.3 && STANDS <= 3.8 && CLEAR > STANDS)
  assert.ok(Math.abs(TURN - 1.8) < .2 && Math.abs(HOLD - 1.6) < .2)
  const dawn = new Dawn()
  for (let i = 0; i < 60 * 9; i++) dawn.update(1 / 60)
  assert.ok(Math.abs(dawn.clock - 9) < 1e-6 && dawn.stands)
})

test('an early click is not lost: it brings the words to their place quickly, without a jump and never backwards', () => {
  for (const at of [0, .4, 1.2, 1.9, 2.5, STANDS - .3]) for (const again of [false, true]) {
    const dawn = new Dawn(), rates = [1]
    for (let t = 0; t < at; t += 1 / 120) dawn.update(1 / 120)
    dawn.finish()
    let time = 0
    while (!dawn.stands) { const before = dawn.clock; dawn.update(1 / 120); time += 1 / 120; rates.push((dawn.clock - before) * 120); if (again) dawn.finish() }
    for (let i = 0; i < 60; i++) { const before = dawn.clock; dawn.update(1 / 120); rates.push((dawn.clock - before) * 120) }
    assert.ok(time <= HASTE + .02, `${at}: ${time}`)
    rates.forEach((rate, i) => assert.ok(rate > .99 && (!i || Math.abs(rate - rates[i - 1]) < .4), `${at}: ${rate}`))
  }
})

test('stories with the old title page still open: nothing of it is shown or passed on', () => {
  const old = readStory({ year: '2026', events: [], title: '又一年', titleLine: '翻一遍', titleOpen: '点亮这一年', texts: { opening: '点一下，往回走一遍', close: '关上' } })
  assert.deepEqual([old.question, old.credit, old.welcome], [story.question, story.credit, story.welcome])
  for (const gone of ['title', 'titleLine', 'titleOpen']) assert.ok(!(gone in old))
  const empty = readStory({ year: '2026', events: [], question: ' ', producer: '', welcome: '' })
  assert.deepEqual([empty.question, empty.credit, empty.welcome], ['', '', ''], 'empty means not shown')
  assert.match(old.texts.next, /[一-鿿]/)
})

test('the credit: the name and 出品, or nothing; every name in one font that has its letters', () => {
  assert.equal(story.credit, 'jingluoyun 出品')
  assert.equal(creditOf('xxx'), 'xxx 出品')
  assert.equal(creditOf('  陈  小雨 '), '陈 小雨 出品')
  assert.equal(creditOf('小雨 出品'), '小雨 出品', 'not twice')
  for (const none of ['', '   ', undefined]) assert.equal(creditOf(none), '')
  for (const name of ['xxx', '陈小雨', 'José Müller', "O’Neil", '小雨 & Chloé']) assert.match(creditFont(creditOf(name)), /^Cormorant/, name)
  for (const name of ['Łukasz', 'Анна', 'Nguyễn']) assert.match(creditFont(creditOf(name)), /^"Noto Serif SC"/, name)
})

// Letters as a font would measure them, for a size of 1.
const measure = letter => letter === ' ' ? { width: .25, left: 0, right: 0, up: 0, low: 0 } : /[!-ÿ]/.test(letter) ? { width: .5, left: -.03, right: .46, up: .7, low: .2 } : { width: 1, left: -.04, right: .95, up: .85, low: .08 }
test('the words stand in the exact middle, large, inside every screen and at any length', () => {
  for (const [w, h] of [[2560, 1440], [1440, 810], [1024, 768], [390, 844], [360, 640], [844, 390]]) for (const text of ['准备好新的一年了吗？', '走吧', '翻开崭新的篇章吧', '这一年辛苦了，准备好和我一起走进崭新的一年了吗？', 'Are you ready for a new year?', 'WWWWWWWWWWWWWWWWWWWWWWWW']) {
    const ask = askPlaces(w, h, text, measure), what = `${w}x${h} ${text}`, left = Math.min(...ask.lines.map(line => line.x + line.left * ask.size)), right = Math.max(...ask.lines.map(line => line.x + (line.left + line.wide) * ask.size))
    assert.ok(left >= 15 && right <= w - 15, what + ' inside the screen')
    for (const line of ask.lines) assert.ok(Math.abs(line.x + (line.left + line.wide / 2) * ask.size - w / 2) < .01, what + ' in the middle')
    assert.ok(Math.abs((ask.top + ask.bottom) / 2 - h / 2) < .01 && ask.top > h * .12, what)
    assert.ok(ask.size >= (w < 600 ? 20 : 24), `${what} readable: ${ask.size}`)
    assert.equal(ask.lines.flatMap(line => line.letters).length, text.replaceAll(' ', '').length, what + ' complete')
    for (const wide of [0, 6, 16, 34]) {
      const sign = signPlace(w, h, ask.bottom, ask.size, wide)
      assert.ok(sign.row - sign.size > ask.bottom && sign.row + sign.size * .4 < h && sign.x >= 15 && Math.abs(sign.x + wide * sign.size / 2 - w / 2) < .01, what + ' the small line below, centred')
      assert.ok(sign.size <= Math.max(14, ask.size * .6), what + ' and small')
    }
  }
  const wide = askPlaces(1920, 1080, story.question, measure)
  assert.equal(wide.lines.length, 1)
  assert.ok(Math.abs(wide.lines[0].wide * wide.size / 1920 - .6) < .02, 'sixty per cent of a wide screen')
  assert.deepEqual(askPlaces(1920, 1080, '', measure).lines, [])
})

test('the words are broken where a reader would', () => {
  assert.deepEqual(breakLine('准备好新的一年了吗？', 2), ['准备好', '新的一年了吗？'])
  assert.deepEqual(breakLine('Are you ready for a new year?', 2), ['Are you ready', 'for a new year?'])
  assert.equal(breakLine('走', 2), null)
  for (const line of breakLine('这一年辛苦了，准备好和我一起走进崭新的一年了吗？', 3)) assert.ok(!/^[，。？了吗的]/.test(line), line)
})
