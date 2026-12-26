// Act 3: the sheep, the castle, the burst, the lake, the words. It starts in the black after act 2 (event `act3`).
// timeline.js holds every moment, stage.js every place; this file only brings them together.
import { Color, HalfFloatType, PerspectiveCamera, Scene, Vector4, WebGLRenderTarget, WebGLRenderer } from 'three'
import { createFilm } from '../post.js'
import { chooseTier, Governor, tier } from '../quality.js'
import { randomSource } from '../random.js'
import { loadStory } from '../story.js'
import { loadCastle } from './castle.js'
import { AMBER, GOLD, JADE, PALE, RED, ROSE, VIOLET, CLIMB, createFireworks } from './fireworks.js'
import { pace } from './gather.js'
import { createAir } from './air.js'
import { createLamps } from './lamps.js'
import { layout, message } from './layout.js'
import { createMessage } from './message.js'
import { createNight } from './night.js'
import { createScore } from './score.js'
import { createShow } from './show.js'
import { createSheep } from './sheep.js'
import { NUMERALS } from '../year.js'
import { EYE, FAR, H, HORIZON, STAGES, frame, picture, placing, stageFor } from './stage.js'
import { loadStrokes } from './strokes.js'
import { restingCursor } from '../cursor.js'
import { BEAT, BURST, CUE, LAND, RISE, castleLight, crouch, dawn, distance, eye, farewell, lookUp, hopX, night as wake, ring, smooth } from './timeline.js'
import { createWater } from './water.js'
import { createWords } from './words.js'

const dim = (color, k) => color.map(c => c * k)
const QUALITY = {                                      // particles first, then the mirror, never the timing
  high: { sheep: 120000, castle: 300000, sparks: 1, mirror: .5, samples: 4, lamps: 1 },
  medium: { sheep: 70000, castle: 170000, sparks: .7, mirror: .4, samples: 4, lamps: .7 },
  low: { sheep: 40000, castle: 90000, sparks: .5, mirror: .3, samples: 2, lamps: .5 },
}

export async function createAct3({ renderer, film, base, story, budget, isMuted = () => false, ear, rest = () => {} }) {      // `rest`: waits for a moment in which nobody would see a late frame
  const quality = QUALITY[budget.name], random = randomSource(31)
  const light = {
    uTime: { value: 0 }, uMirrored: { value: 1 }, uFine: { value: 1 }, uPlace: { value: new Vector4(...placing(16 / 9)) },
    uBurstAt: { value: Array.from({ length: 4 }, () => new Vector4(0, 70, -90, 1)) }, uBurstLight: { value: Array.from({ length: 4 }, () => new Color(0, 0, 0)) },
  }
  const uRes = { value: renderer.domElement.height || H }, dots = { uTime: light.uTime, uRes, uPlace: light.uPlace, uFine: light.uFine, uMirrored: light.uMirrored }, scene = new Scene(), camera = new PerspectiveCamera()
  scene.background = new Color(0)
  const night = createNight(light, uRes), water = createWater(light, STAGES.wide.sheep), fireworks = createFireworks(light, uRes, quality.sparks)
  const air = createAir(light, uRes, fireworks.uniforms)
  const score = createScore(base + story.music.act3.file, isMuted, ear)
  const strokes = await loadStrokes(base + 'fonts/hanzi-medians.bin', [story.closingLine, ...story.leftCard, ...story.rightCard].join('')).catch(() => ({}))
  const sheep = await createSheep(base + 'models/sheep.glb', dots, quality.sheep)
  const castle = await loadCastle(base + 'models/castle.glb', light, dots, quality.castle), screen = renderer.domElement
  // The window may change at any moment, also while all this is still being prepared behind act 1. So nobody keeps a size: the canvas is asked again whenever it counts (`fit`).
  // Lamps, lanterns and words are made for one kind of screen (upright, wide, or a phone lying down, where the words make room for the buttons) and for so many pixels.
  // `wish`: what the canvas needs now. When it no longer suits what was made, they are made anew.
  const wish = () => { const aspect = screen.width / screen.height; return { kind: stageFor(aspect), low: innerHeight <= 480, pixels: Math.min(1.5, Math.max(.5, screen.height / picture(aspect).height)) } }
  const suits = (made, now = wish()) => made.kind === now.kind && made.low === now.low && now.pixels < made.pixels * 1.2
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let times = null                                      // when the words leave and the last message stands: `farewell` in timeline.js
  async function dress(made) {
    const { kind, low, pixels } = made
    const lamps = await createLamps(STAGES[kind].lanterns, STAGES[kind].lotus, light, dots, quality.lamps)
    const words = await createWords(layout(story, kind, low), light, uRes, pixels, strokes, reduced)
    times ??= farewell(words.end)
    words.leave(times.leave)
    const last = await createMessage(message(story, kind), { from: words.boxes, times, font: base + NUMERALS, light, uRes, pixels, calm: reduced }), flat = [...words.objects, ...last.objects]
    return { made, lamps, words, last, objects: [...lamps.objects, ...flat], flat }
  }
  let set
  do { times = null; set = await dress(wish()) } while (!suits(set.made))
  let kind = set.made.kind, stage = STAGES[kind]
  water.set(stage)
  for (const part of [night, water, fireworks, air, sheep, castle, set]) scene.add(...part.objects)

  // ---- the show: [second, what to do]; things are launched a little ahead, with the exact second as their birth
  const flashes = []
  const flash = (at, color, power, birth, wide, fade = 1.5, smoke = .16) => flashes.push({ at, color, power, birth, wide, fade, smoke })      // wide, smoke: size and strength of the glow in the sky
  function shell(at, radius, count, birth, o, power = .3) {
    fireworks.rise(at, birth, { free: o.free, long: o.rise, ...o.shell })
    fireworks.burst(at, radius, count, birth, { drag: 2.1, fall: 4.4, life: 2.3, trail: .95, light: 1.35, width: 1, color: GOLD, tail: dim(AMBER, .5), ...o })
    flash(at, o.color ?? GOLD, power, birth, radius * 1.5)
  }
  // A place of the picture while the camera looks up for the grand firework (units as in stage.js), in metres at depth z.
  function inPicture(x, y, radius, z) {
    const { height, horizon, focal } = picture(kind === 'upright' ? 1170 / 2200 : 16 / 9), { lift, zoom } = view(1), k = focal * zoom / (stage.sheep[2] + distance(BURST) - z)
    return [[x / k, eye(BURST) + ((1 - horizon) / 2 * height + lift - y) / k, z], radius / k]
  }
  const view = up => reduced ? { lift: 0, zoom: 1 } : { lift: stage.up.lift * up, zoom: 1 + (stage.up.zoom - 1) * up }
  const willow = { drag: 1.35, fall: 4.6, life: 6.6, trail: 2.9, color: GOLD, tail: dim(AMBER, .8), light: 1.15, width: .95, loose: .34 }
  const show = [
    [CUE.left, () => shell([-13.5, 12.5, 56], 5.2, 150, CUE.left + LAND, { rise: .62 }, .10)],
    [CUE.right, () => shell([14.2, 13.8, 54], 5.6, 150, CUE.right + LAND, { rise: .62, color: RED, tail: dim(RED, .35) }, .10)],
    // The grand one. Its shell climbs from behind the castle, bends over the tower and arrives in the dark beat.
    [BURST - CLIMB, () => {
      const [at, radius] = inPicture(...stage.grand, -72), from = [at[0] - radius * 1.3, 1.5, at[2]]
      fireworks.rise(at, BURST, { from, long: 2.05, light: 11, width: 3, trail: .8 })
      // A full ball: a dense golden shell with an even edge, a red one half as wide, a pale heart; the tips bend over and glitter.
      const ball = { drag: 2.15, fall: 5.4, life: 3.5, trail: 1.15, loose: .10, color: GOLD, tail: dim(AMBER, .55) }, much = stage.dense
      fireworks.burst(at, radius, 760 * much, BURST, { ...ball, light: 1.7, width: 1.45 })
      fireworks.burst(at, radius * .80, 320 * much, BURST + .03, { ...ball, light: 1.2, width: 1.05, life: 3.1, loose: .2, color: PALE, tail: dim(GOLD, .5) })
      fireworks.burst(at, radius * .55, 260 * much, BURST + .06, { ...ball, fall: 4.2, light: 1.7, width: 1.3, life: 2.7, loose: .14, color: RED, tail: dim(RED, .45) })
      fireworks.burst(at, radius * .25, 70 * much, BURST + .06, { ...ball, fall: 3, light: 1.0, width: 1.1, life: 1.9, trail: .6, color: PALE, tail: dim(GOLD, .5) })
      flash(at, dim([1, .47, .13], 1), 1.0, BURST, 24, 5.5, .05); flash([0, 40, -40], GOLD, 1.25, BURST + .02, 26, .95, .05)      // the sky around stays deep blue
      for (let i = 0; i < 40; i++) {                   // crackle where the sparks burn out
        const a = i * 2.399963, out = radius * (.35 + .68 * Math.sqrt((i + .5) / 40)), r = .7 + .3 * random()
        fireworks.burst([at[0] + Math.cos(a) * out * r, at[1] + Math.sin(a) * out * r - 3.5, at[2] + 3], radius * (.035 + .03 * random()), 11, BURST + 2.0 + 1.3 * random(), { drag: 3.4, fall: 3, life: .75, trail: .2, light: 1.4, width: .8, color: i % 4 ? PALE : GOLD, tail: GOLD })
      }
    }],
    // From the next half beat on, pairs of large ones open left and right of it, at different heights.
    ...[.5, .55, .75, .81, 1.5, 1.58, 2.5, 2.6].map((beat, i) => {
      const birth = BURST + beat * BEAT, [color, second] = [[RED, GOLD], [GOLD, RED], [ROSE, PALE], [RED, GOLD], [GOLD, ROSE], [ROSE, GOLD], [GOLD, RED], [RED, PALE]][i]
      return [birth - CLIMB, () => {
        const [at, radius] = inPicture(...stage.crown[i], -64 - 3 * (i % 3)), long = i % 3 === 1
        const from = [at[0] + [.20, -.10, -.16, .24, .05, .13, .27, -.22][i] * at[1], 1.5, at[2]]      // every shell leans its own way
        shell(at, radius, 210 * Math.sqrt(stage.dense), birth, { shell: { from }, rise: [1.75, 2.0, 1.6, 1.9, 2.05, 1.7, 1.55, 1.85][i], color, tail: dim(color === GOLD ? AMBER : color, .42), life: long ? 3.0 : 2.4, trail: long ? 1.6 : 1.05, fall: long ? 5 : 4.4, loose: .12, light: 1.6, width: 1.2 }, .15)
        fireworks.burst(at, radius * .48, 60, birth, { drag: 2.2, fall: 2.8, life: 1.7, trail: .6, light: 1.2, width: .9, color: second, tail: dim(second, .4) })
      }]
    }),
    [BURST + .1, () => { for (const home of [...stage.lotus, ...stage.lanterns]) fireworks.fall([home.at[0], home.at[1] + (home.at[1] > .1 ? 1 : .25), home.at[2]], home.when, { after: BURST + .35 }) }],
    ...[[-52, 56, 18], [38, 60, 18], [-20, 58, 15], [66, 52, 18]].map(([x, y, radius], i) => {
      const birth = CUE.roll + i * .84
      return [birth - CLIMB, () => shell([x * stage.narrow, y, -62], radius, 210, birth, i % 2 ? { color: RED, tail: dim(RED, .35), life: 2.1 } : { life: 2.1, trail: 1.1 }, .34)]
    }),
    // Three pairs on the beat, left and right of the towers, each pair higher and wider than the last; one of the two a moment later.
    ...[0, .75, 1.6].flatMap((later, i) => [-1, 1].map(side => {
      const birth = CUE.pairs + later + (side < 0 ? 0 : .11), radius = [13, 15.5, 18][i], red = (i + (side > 0)) % 2
      return [birth - CLIMB, () => {
        const at = [side * [27, 41, 58][i] * stage.narrow, [44, 55, 50][i], -60 - 9 * i]
        shell(at, radius, 190, birth, { color: red ? RED : GOLD, tail: dim(red ? RED : AMBER, .4), life: 2.3, trail: 1.05, light: 1.5, width: 1.15 }, .16)
        fireworks.burst(at, radius * .5, 60, birth, { drag: 2.2, fall: 2.8, life: 1.7, trail: .6, light: 1.2, width: .9, color: red ? GOLD : PALE, tail: dim(AMBER, .4) })
      }]
    })),
    [CUE.crown - CLIMB, () => {
      // Five willows, the inner ones first: together they span the whole sky above the roofs.
      for (const [[x, y, z], radius, count, later, o] of [[[-31.5, 53, -90], 19, 330, 0], [[32.5, 54, -92], 18.5, 330, .14], [[0, 53, -90], 29, 560, .5], [[-68, 50, -96], 17, 260, 1.0, { life: 4.4 }], [[70, 53, -98], 16.5, 260, 1.12, { life: 4.4 }]]) {
        const at = [x * stage.narrow, y, z]
        fireworks.rise(at, CUE.crown + later)
        fireworks.burst(at, radius, count * stage.dense, CUE.crown + later, { ...willow, ...o })
        flash(at, GOLD, .34, CUE.crown + later, radius * 1.8, .42)
      }
    }],
    // The salute for the last message: pairs left and right of it on the moment it stands, then willows over the whole sky.
    ...stage.salute.slice(0, reduced ? 2 : undefined).map(([x, y, size, later], i) => {
      const birth = times.arrive + later, wide = size > 260 && !reduced, color = [GOLD, RED, ROSE, GOLD, RED, ROSE][i % 6], z = -62 - 4 * (i % 4)
      return [birth - CLIMB, () => {
        const k = picture(kind === 'upright' ? .5 : 16 / 9).focal / (FAR - z), at = [x / k, EYE + (HORIZON - y) / k, z], radius = size / k
        if (wide) { shell(at, radius, 330 * stage.dense, birth, { ...willow, life: 4.6 }, .22); return }
        shell(at, radius, 210 * Math.sqrt(stage.dense), birth, { color, tail: dim(color === GOLD ? AMBER : color, .42), life: 2.5, trail: 1.1, loose: .12, light: 1.6, width: 1.2 }, reduced ? .06 : .18)
        fireworks.burst(at, radius * .48, 64, birth, { drag: 2.2, fall: 2.8, life: 1.7, trail: .6, light: 1.2, width: .9, color: i % 2 ? GOLD : PALE, tail: dim(AMBER, .4) })
      }]
    }),
  ].sort((a, b) => a[0] - b[0])
  const TINT = [GOLD, ROSE, RED, JADE, GOLD, VIOLET, ROSE, RED], PAINT = { gold: GOLD, red: RED, rose: ROSE, pale: PALE, jade: JADE, violet: VIOLET }
  let coming = null, salvo = 0, rich = 1
  // Then the show that never ends: quiet and far away while the words are written, then it grows.
  // While they leave it is quiet again; with the last message the second show begins, and that one stays.
  const chance = randomSource(new URLSearchParams(location.search).has('fixed') ? 7 : 1 + Math.floor(Math.random() * 1e9)), RING = 64
  let festival = createShow({ start: CUE.words + .8, loud: set.words.end - 1.2, random: chance, calm: reduced }), finale = false
  const HEART = Array.from({ length: 76 }, (_, i) => { const a = i / 76 * 2 * Math.PI; return [16 * Math.sin(a) ** 3 / 16, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 16, 0] })
  function festive(f) {
    const { at, radius, birth } = f, color = PAINT[f.color], second = PAINT[f.second], size = radius / 19, o = { color, tail: dim(color, .42), light: 1.6, width: 1.25, life: 2.2, trail: 1.0 }, power = (reduced ? .05 : .11) * Math.min(1.2, size)
    const count = Math.round((44 + 118 * Math.min(1.25, size)) * (reduced ? .7 : 1))
    if (f.kind === 'willow') { shell(at, radius, count * 1.2, birth, { ...willow, color, tail: dim(f.color === 'gold' ? AMBER : color, .6), life: 4.4, trail: 2.3, light: 1.35 }, power * 1.2)
    } else if (f.kind === 'distant') {
      shell(at, radius, 46, birth, { ...o, light: birth < set.words.end || birth > times.leave && birth < times.arrive ? .75 : .95, width: .75, life: 2.1, trail: .7, loose: .12, shell: { light: .9, width: .5 } }, .02)
    } else if (f.kind === 'heart') {
      shell(at, radius * .30, 26, birth, { ...o, color: PALE, light: .5, life: 1.1 }, power)
      fireworks.figure(at, HEART, radius, birth, { ...o, drag: 2.6, fall: 1.0, life: 3.1, trail: .42, light: 1.7, width: 1.15 })
    } else if (f.kind === 'ring') {
      const a = random() * 6.28, lean = .25 + .5 * random(), ca = Math.cos(a), sa = Math.sin(a)
      const circle = Array.from({ length: RING }, (_, i) => { const b = i / RING * 2 * Math.PI, x = Math.cos(b), y = Math.sin(b) * lean; return [x * ca - y * sa, x * sa + y * ca, Math.sin(b) * Math.sqrt(1 - lean * lean) * .5] })
      shell(at, radius * .52, count * .55, birth, { ...o, color: second, tail: dim(second, .4), trail: .7 }, power)
      fireworks.figure(at, circle, radius, birth, { ...o, drag: 2.1, fall: 2.2, trail: .5, light: 1.6, width: 1.1 })
    } else {
      shell(at, radius, count, birth, { ...o, loose: .12, life: f.kind === 'crackle' ? 1.7 : 2.2 }, power)
      if (size > .45) fireworks.burst(at, radius * .46, count * .32, birth, { drag: 2.2, fall: 2.6, life: 1.7, trail: .6, light: 1.15, width: .9, color: second, tail: dim(second, .4) })
      // Crackle: where it burns out, small quick bursts.
      if (f.kind === 'crackle') for (let i = 0; i < 15; i++) {
        const a = i * 2.399963, out = radius * (.45 + .55 * Math.sqrt((i + .5) / 15))
        fireworks.burst([at[0] + Math.cos(a) * out, at[1] + Math.sin(a) * out - 1, at[2]], radius * (.11 + .07 * random()), 12, birth + 1.0 + .9 * random(), { drag: 3.4, fall: 3, life: .75, trail: .2, light: 1.25, width: .75, color: i % 3 ? PALE : color, tail: GOLD })
      }
    }
  }
  function endless(t) {
    if (t < CUE.words + .8 - CLIMB) return
    if (!finale && t >= times.leave - 1.2) {
      finale = true; coming = null
      festival = createShow({ start: Math.max(t + CLIMB, times.leave + .9), loud: times.arrive + .6, random: chance, calm: reduced })
      festival.set({ rich })
      keepClear()
    }
    while (!coming || t >= coming.birth - CLIMB) {
      if (coming && coming.kind !== 'pause') { festive(coming); if (coming.salvo) salvo = coming.birth }
      do coming = festival.next(); while (coming.birth < t + 1.4)       // what a long pause has missed stays missed
    }
  }
  const full = [0, 0]                                   // the canvas as this act knows it
  const steps = [
    [0, () => sheep.play('idle')], [CUE.scratch, () => sheep.play('scratch', { once: true, blend: .08 })],
    ...[CUE.left, CUE.right, CUE.middle].flatMap(at => [[at, () => sheep.play('hop', { once: true, blend: .10 })], [at + 1.22, () => sheep.play('idle')]]),
    [CUE.arms, () => sheep.play('open_arms', { once: true })], [CUE.arms + 1.69, () => sheep.play('cheer', { blend: .05 })],
    [CUE.words + .4, () => sheep.play('idle', { blend: .5 })], [set.words.end + .4, () => { stay = 0 }],
  ].sort((a, b) => a[0] - b[0])
  let clear = false                                     // the words have gone: from now on the sparks keep clear of the message
  let t = 0, shown = 0, stepped = 0, stay = null, happy = 0, saluted = false, started = false, width = 16, height = 9, reflect = quality.mirror, sharp = 1      // sharp: size of the film, of the screen's pixels

  function place() {
    // When all is written the camera breathes, slowly enough not to be noticed.
    const calm = smooth(CUE.words, CUE.words + 12, t)
    frame(camera, width / height, stage.sheep[2] + distance(t) - stage.closer * smooth(16, 25, t) - .22 * calm * Math.sin((t - CUE.words) * .41), eye(t) + .028 * calm * Math.sin(t * .33), .10 * Math.sin(t * .19) * smooth(1, 6, t), view(lookUp(t)))
    night.follow(camera)
  }
  function update(dt) {
    if (!started) return
    t += dt
    const heard = score.clock
    if (heard !== null) { const gap = heard - t; if (Math.abs(gap) < .12) t += gap * Math.min(1, dt * 2); else if (gap > 0 && gap < 3) t += gap; else score.start(t) }
    step(dt)
    score.update(t)
  }
  function step(dt) {
    light.uTime.value = t
    while (shown < show.length && t >= show[shown][0]) show[shown++][1]()
    while (stepped < steps.length && t >= steps[stepped][0]) steps[stepped++][1]()
    endless(t)
    if (stay !== null) {                               // it bounces, rests a moment, bounces again
      stay += dt; happy = Math.max(0, happy - dt)
      sheep.play(stay % 13 < 8.6 || happy > 0 ? 'cheer' : 'idle', { blend: .3 })
    }
    const low = crouch(t), x = hopX(t)
    sheep.group.position.set(x, 0, stage.sheep[2])
    sheep.group.rotation.y = -.10 * x
    sheep.group.scale.set(1 + .06 * low, 1 - .17 * low, 1 + .06 * low)
    sheep.uniforms.uLit.value = 1 - .25 * smooth(8, 9.4, t) * (1 - smooth(RISE - .1, RISE + .3, t))
    sheep.update(dt, t)
    castle.uniforms.uPower.value = castleLight(t)
    castle.update(t)
    set.lamps.update(t)
    set.words.update(t)
    set.last.update(t)
    if (!saluted && t >= times.arrive) { saluted = true; happy = 5 }
    night.uDim.value = wake(t)
    air.uniforms.uAwake.value = smooth(CUE.lamps, CUE.lamps + 5, t)
    air.uniforms.uHaze.value = dawn(t) * (1 - smooth(RISE, RISE + 4, t))
    water.uniforms.uDawn.value = dawn(t)
    night.uniforms.uWarm.value = smooth(RISE + 2, RISE + 6, t) * castleLight(t)
    fireworks.uniforms.uKeep.value = smooth(CUE.words - 2.6, CUE.words - .8, t) * (1 - smooth(times.leave, times.leave + .8, t) + smooth(times.gather + .2, times.arrive - .8, t))
    if (!clear && t >= times.leave + .85) { clear = true; guard() }
    const rings = smooth(1.6, 2.8, t)
    water.uniforms.uRing.value = rings
    water.uniforms.uRace.value = ring(t)
    water.uniforms.uFeet.value.set(x, stage.sheep[2], 1, 1.8)
    water.uniforms.uTitle.value = smooth(CUE.title - 1, CUE.title + .6, t) * (1 - smooth(times.leave + .4, times.leave + 3, t))
    // The four brightest fireworks light the smoke, the roofs and the lake.
    for (let i = flashes.length - 1; i >= 0; i--) if (t > flashes[i].birth + 7) flashes.splice(i, 1)
    for (const f of flashes) { const age = t - f.birth; f.now = age < 0 ? 0 : f.power * smooth(0, .07, age) * Math.exp(-age * f.fade) }
    flashes.sort((a, b) => b.now - a.now)
    for (let i = 0; i < 4; i++) {
      const f = flashes[i]
      light.uBurstLight.value[i].setRGB(0, 0, 0)
      if (!f || f.now <= 0) continue
      light.uBurstLight.value[i].setRGB(...f.color).multiplyScalar(f.now)
      light.uBurstAt.value[i].set(...f.at, 1)
      const depth = (330 + camera.position.z) / (camera.position.z - f.at[2])      // the smoke is painted on the sky behind
      night.uniforms.uSmoke.value[i].set(f.at[0] * depth, f.at[1] * depth, f.wide * depth, f.smoke)
    }
    fireworks.update(t)
    film.fade.value = 1
    place()
  }
  function launch(sx, sy) {                            // a firework where the click was; 0..1 from the top left
    if (t < CUE.words) return false
    const p = camera.projectionMatrix.elements, deep = 88, nx = sx * 2 - 1, ny = 1 - sy * 2
    const at = [camera.position.x + nx / p[0] * deep, Math.max(7, camera.position.y + (ny + p[9]) / p[5] * deep), camera.position.z - deep], color = TINT[Math.floor(random() * TINT.length)], big = 5 + 2.4 * random()
    shell(at, big, 150, t + .95, { color, tail: dim(color, .4), rise: .95, free: true, life: 2.2, trail: .85, light: 1.3 }, .10)
    happy = 2.4
    return true
  }

  function resize(w, h) {
    full[0] = w; full[1] = h
    if (sharp < 1) { w = Math.round(w * sharp); h = Math.round(h * sharp); film.resize(w, h) }
    width = w; height = h
    uRes.value = h
    light.uPlace.value.set(...placing(w / h))
    light.uFine.value = H / picture(w / h).height       // trails and dots stay in proportion to the picture
    water.resize(w, h, reflect)
    if (stageFor(w / h) !== kind) { kind = stageFor(w / h); stage = STAGES[kind]; water.set(stage) }
    if (!suits(set.made)) dressing ??= again().finally(() => { dressing = null })
    keepClear()
    place()
  }
  const fit = () => { if (screen.width !== full[0] || screen.height !== full[1]) resize(screen.width, screen.height) }
  function keepClear() {
    festival.set({ zones: finale ? [set.last.zone] : set.words.zones, kind, aspect: width / height })
    guard()
  }
  function guard() {
    const { x: fx, y: fy, z: hz, w: hy } = light.uPlace.value, aspect = width / height
    ;[...(clear ? [set.last.zone] : set.words.zones), null, null].slice(0, 3).forEach((zone, k) => {
      const keep = fireworks.uniforms.uKeepOut.value[k]
      if (!zone) return keep.set(-9, -9, 0, 0)
      const x = zone.slice(0, 2).map(v => ((v / 1280 - 1) * fx + 1) / 2 * aspect), y = zone.slice(2).map(v => (hz + (hy - v) / 720 * fy + 1) / 2)
      keep.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (x[1] - x[0]) / 2, (y[0] - y[1]) / 2)
    })
  }
  // Lamps and words anew, until they suit the window. One at a time: whatever changes meanwhile is seen at the end of the round.
  let dressing = null
  async function again() {
    const limit = pace.limit, drop = objects => { for (const { geometry, material } of objects) { geometry.dispose(); material.dispose(); for (const { value } of Object.values(material.uniforms)) if (value?.isTexture) value.dispose() } }
    try {
      while (!suits(set.made)) {
        if (started) pace.limit = 200                  // before that act 1 is playing in front: small steps
        const next = await dress(wish())
        if (!suits(next.made)) { drop(next.objects); continue }
        for (const object of next.objects) await prepare(object)
        scene.remove(...set.objects)
        drop(set.objects)
        set = next
        scene.add(...set.objects)
        keepClear()
        if (started) step(0)
      }
    } finally { pace.limit = limit }
  }
  function draw() {
    fit()
    for (const object of set.flat) { object.userData.on = object.visible; object.visible = false }
    water.reflect(renderer, scene, camera, uRes)
    for (const object of set.flat) object.visible = object.userData.on
    film.render(scene, camera, t)
  }
  // Ahead of time only the shaders are made. The graphics card gets all the shapes in one go in the black before act 3 (0.1 s).
  // Not one by one during act 1: Chrome's page process crashed when that ran while hand tracking was starting.
  const tiny = new WebGLRenderTarget(8, 8, { type: HalfFloatType })
  async function prepare(object) {
    await rest()
    renderer.setRenderTarget(tiny)
    const compiled = object === night.once ? renderer.compileAsync(object, camera) : renderer.compileAsync(object, camera, scene)
    renderer.setRenderTarget(null)
    await compiled
  }
  async function warm() {
    place()
    // One after the other: all at once hold up a frame for 40 ms.
    for (const object of [...scene.children, night.once]) await prepare(object)
    for (fit(); dressing; fit()) await dressing        // the window has changed in the meantime
  }
  // It is a whole picture from the middle of the show, with mirror and film and a few sparks: whatever is drawn for the first time later costs a long frame.
  function upload() {
    const was = [], { uTime, uBurstLight } = light, { fade } = film, bright = fade.value, now = uTime.value
    uTime.value = 26; fade.value = 0; fireworks.sample(26)
    for (const color of uBurstLight.value) color.setRGB(.02, .01, .005)
    scene.traverse(object => { was.push([object, object.visible]); object.visible = true })
    night.bake(renderer)
    for (let i = 0; i < 2; i++) draw()
    for (const [object, visible] of was) object.visible = visible
    for (const color of uBurstLight.value) color.setRGB(0, 0, 0)
    uTime.value = now; fade.value = bright; fireworks.clear()
    tiny.dispose()
  }
  fit()
  await warm()
  return {
    scene, camera, air, sheep, castle, water, fireworks, night, score, light, launch, update, draw, resize,
    get time() { return t }, get started() { return started }, get end() { return set.words.end }, get leave() { return times.leave }, get arrive() { return times.arrive }, showing: () => ({ words: set.words.objects.some(object => object.visible), message: set.last.objects.every(object => object.visible) }), get stage() { return kind }, get sounding() { return score.playing },
    get size() { return { width, height, aspect: camera.aspect, film: film.height, mirror: [water.target.width, water.target.height], words: set.made } },
    start(at = 0) {
      started = true
      fit()
      film.samples(quality.samples)
      upload()
      if (at) this.skip(at)
      step(0)
      score.start(t)
    },
    skip(seconds) { for (const until = t + seconds; t < until - 1e-6;) { const dt = Math.min(1 / 60, until - t); t += dt; step(dt) } if (score.playing) score.start(t); score.update(t) },
    info: () => ({ salvo, ...renderer.info.memory, sparks: fireworks.burning }),
    // Fewer sparks before anything else, then a smaller mirror, then a smaller film.
    thin(scale) {
      fireworks.thin(quality.sparks * scale)
      rich = scale
      festival.set({ rich })
      const woolly = Math.floor(quality.sheep * Math.max(.5, scale))
      sheep.points.geometry.setDrawRange(0, woolly)
      sheep.uniforms.uEnergy.value = 1 / woolly        // the dots that stay carry the light of all
      const mirror = scale < .7 ? Math.min(.3, quality.mirror) : quality.mirror, size = scale < .45 ? .6 : scale < .7 ? .78 : 1
      if (mirror === reflect && size === sharp) return
      reflect = mirror; sharp = size
      if (scale < .45) film.samples(Math.min(2, quality.samples))
      resize(...full)
    },
  }
}

// Joins the act to the page: credit line, clicks of the mouse and of the finger.
export function attach(act, story, pointer) {
  const $ = id => document.getElementById(id), begin = $('begin')
  document.body.dataset.act = '3'
  $('credit').textContent = [story.music.credit, story.music.act3.credit].map(line => line.replace('\n', ' · ')).join('\n')
  $('hint').classList.remove('on')
  setTimeout(() => document.body.classList.remove('dark'), 2600)
  begin.hidden = false
  begin.setAttribute('aria-label', 'Happy New Year')
  begin.onclick = () => act.launch(pointer.x, pointer.y)
  $('ending').textContent = [...story.leftCard, ...story.rightCard, `Happy New Year ${Number(story.year) + 1}`, story.closingLine, `${story.welcome} ${Number(story.year) + 1}`].join(' ')
}

// ?act=3 opens the act alone, for review; with &preview=1 (the studio) it starts at the words.
export async function review(base, params) {
  const story = await loadStory(base), canvas = document.getElementById('film'), direct = document.body
  const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad/i.test(navigator.userAgent)
  const budget = tier(params.has('tier') ? Number(params.get('tier')) : chooseTier({ mobile, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory }))
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }), film = createFilm(renderer), governor = new Governor()
  const { createMusic } = await import('../music.js'), music = createMusic(document.getElementById('sound'), base + story.music.file, story.texts)
  let act = null, pixels = 0
  const resize = () => {
    pixels = devicePixelRatio
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(budget.pixels / (innerWidth * innerHeight)))); renderer.setSize(innerWidth, innerHeight, false)
    film.resize(renderer.domElement.width, renderer.domElement.height)
    act?.resize(renderer.domElement.width, renderer.domElement.height)
  }
  resize()
  pace.limit = 200
  act = await createAct3({ renderer, film, base, story, budget, isMuted: () => music.audio.muted })
  addEventListener('resize', resize)
  resize()
  const pointer = { x: .5, y: .5 }, ring = restingCursor(document.getElementById('cursor'))
  addEventListener('pointermove', event => { pointer.x = event.clientX / innerWidth; pointer.y = event.clientY / innerHeight; ring.move(event.clientX, event.clientY) })
  addEventListener('pointerdown', event => { pointer.x = event.clientX / innerWidth; pointer.y = event.clientY / innerHeight })
  attach(act, story, pointer)
  act.start(params.has('at') ? Number(params.get('at')) : params.has('preview') ? CUE.title - .4 : 0)
  window.act3 = act
  act.draw()
  direct.classList.add('ready')
  let last
  const tick = now => {
    const elapsed = now - (last ?? now)
    last = now
    if (devicePixelRatio !== pixels) resize()
    act.update(Math.min(50, elapsed) / 1000)
    act.draw()
    if (!params.has('fixed') && governor.frame(elapsed)) act.thin(governor.scale)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
