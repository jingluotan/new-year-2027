import { restingCursor } from './cursor.js'
import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import './style.css'
import { createFilm } from './post.js'
import { createHero } from './hero.js'
import { faceAlong, loadHorse } from './horse.js'
import { createInstruments } from './instruments.js'
import { placeBlanks, placeEvents, roadView, starChart } from './layout.js'
import { createLights } from './lights.js'
import { Governor, chooseTier, tier } from './quality.js'
import { createRoad, roadPath } from './road.js'
import { createSky } from './sky.js'
import { formatDate, loadStory } from './story.js'
import { smooth } from './act2.js'
import { BORN, CLEAR, Dawn, HOLD, STANDS, TURN, Timeline, WAKE, revealOrder, runningDate } from './timeline.js'
import { LINE_FONT, LINE_WEIGHT, createTitle, creditFont } from './title.js'
import { tracking } from './tracking.js'
import { createMusic } from './music.js'
import { createPassage, createSink } from './passage.js'
import { createViewer } from './viewer.js'
import { NUMERALS, yearPoints } from './year.js'

const HORSE_SCALE = 1.36, STRIDE = 3.1 * HORSE_SCALE   // the road keeps up with the hooves, see docs/models.md
const base = import.meta.env.BASE_URL, $ = id => document.getElementById(id)
const params = new URLSearchParams(location.search)

async function film() {
  window.opening?.(.4)
  document.body.classList.add('dawn')
  const story = await loadStory(base)
  const path = roadPath()
  const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad/i.test(navigator.userAgent)
  const budget = tier(chooseTier({ mobile, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory }))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  const renderer = new WebGLRenderer({ canvas: $('film'), antialias: false, alpha: false, powerPreference: 'high-performance' })
  renderer.autoClear = true
  const [horse, year] = await Promise.all([
    loadHorse(base + 'models/horse.glb', share => window.opening?.(.45 + .5 * share)), yearPoints(story.year, budget.hero, base + NUMERALS),
  ])
  horse.group.scale.setScalar(HORSE_SCALE)
  horse.group.position.copy(path.horse)
  faceAlong(horse.group, path.tangent, path.turn)
  horse.update(0)

  const lens = {
    uTime: { value: 0 }, uDim: { value: 1 }, uScale: { value: 1 }, uPixel: { value: 1 }, uFocus: { value: 8 }, uAperture: { value: .042 },
  }
  const scene = new Scene(), camera = new PerspectiveCamera(34, 1, .1, 400), still = camera.clone()
  const order = revealOrder(story.events.length, story.blankLights)
  const sink = createSink(path)
  const hero = createHero(horse, year.points, budget.hero, lens), road = createRoad(path, budget.road, lens, sink.tube)
  const lights = createLights(order.map(item => ({ blank: item.event === undefined })), lens, sink.uniforms)
  const sky = createSky(lens, sink.uniforms)
  const instruments = createInstruments({ lens, hero: hero.uniforms, contour: year.contour, lights: lights.uniforms, count: order.length, events: story.events.length, reduced })
  const title = createTitle(story, year.contour, lens, hero, reduced), waiting = camera.clone()
  hero.uniforms.uCalm.value = reduced ? 1 : 0
  scene.add(horse.group)
  for (const part of [sky, hero, road, lights, instruments, title]) scene.add(...part.objects)
  hero.uniforms.uBack.value.copy(path.tangent).negate().setY(.12)

  const finish = createFilm(renderer), line = new Timeline(order.map(item => item.time)), dawn = new Dawn(), governor = new Governor()
  const viewer = createViewer($('viewer'), reduced)
  const music = createMusic($('sound'), base + story.music.file, story.texts)
  $('credit').textContent = story.music.credit
  const passage = await createPassage({
    scene, lens, path, sink, horse, hero, road, lights, sky, camera, still, budget, reduced, ending: story.ending, film: finish, music,
  })
  const pointer = { x: .5, y: .5, sx: 0, sy: 0 }, opens = new Set()
  let clock = 0, opened = null, quiet = 0              // opened: the second of the click on the words

  const spots = order.map((item, i) => {
    if (item.event === undefined) return { item, i }
    const event = story.events[item.event], button = document.createElement('button')
    button.className = 'memory'
    button.disabled = true
    const label = document.createElement('span'), date = document.createElement('time')
    date.textContent = formatDate(event.date).slice(5)
    label.append(date, event.note)
    button.append(label)
    $('sky').append(button)
    const spot = { item, i, event, button, date, day: date.textContent, x: 0, y: 0, near: 1 }
    button.setAttribute('aria-label', `${spot.day} ${event.note}`)
    button.onclick = () => openPhoto(spot)
    return spot
  })
  const events = spots.filter(spot => spot.button)

  // ---- framing
  const look = new Vector3(), eye = new Vector3(), at = new Vector3()
  let pixels = 0                                       // the devicePixelRatio it was made for
  function resize() {
    pixels = devicePixelRatio
    const width = innerWidth, height = innerHeight, aspect = width / height, wide = aspect >= 1.2
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(budget.pixels / (width * height)))
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    const [w, h] = [renderer.domElement.width, renderer.domElement.height]
    finish.resize(w, h)
    act?.resize(w, h)
    camera.fov = still.fov = wide ? 34 : 46
    camera.aspect = still.aspect = aspect
    look.set(wide ? 0 : -1.5, 1.34, 0)
    eye.set(look.x, 1.95, wide ? 8.2 * Math.max(1, 1.62 / aspect) : 9.4)
    still.position.copy(eye)
    still.lookAt(look)
    still.updateProjectionMatrix()
    still.updateMatrixWorld()
    camera.updateProjectionMatrix()
    lens.uScale.value = h * camera.projectionMatrix.elements[5] / 2
    lens.uPixel.value = Math.max(.75, h / 1080)
    const visible = 2 * eye.z * Math.tan(camera.fov * Math.PI / 360) * aspect
    hero.uniforms.uCentre.value.set(look.x, look.y, 0)
    hero.uniforms.uYear.value = Math.min(1, visible * .88 / 5.4)

    if (opened === null) {                              // the opening, seen from where the camera waits
      waiting.copy(still); waiting.position.z -= reduced ? 0 : .55; waiting.lookAt(look); waiting.updateMatrixWorld()
      title.resize(width, height, ratio, waiting)
    }

    const view = roadView(path, still, width, height)
    const eventPlaces = placeEvents(events.map(({ event }) => [...event.note].length), view), blankPlaces = placeBlanks(story.blankLights, eventPlaces, view)
    document.body.classList.toggle('taking-turns', eventPlaces.some(place => place.alone))
    const forward = still.getWorldDirection(new Vector3())
    for (const { item, i } of spots) {
      const place = item.event === undefined ? blankPlaces[item.blank] : eventPlaces[item.event]
      if (item.event !== undefined) {
        spots[i].button.style.fontSize = place.size + 'px'
        spots[i].button.style.setProperty('--drop', place.drop + 'px')
        spots[i].button.style.setProperty('--shift', (place.shift ?? 0) + 'px')
      } else lights.uniforms.uBlank.value[i] = place.hidden ? 2 : 1
      at.set(place.x * 2 - 1, 1 - place.y * 2, .5).unproject(still).sub(still.position).normalize()
      lights.homes[i].copy(still.position).addScaledVector(at, place.depth / at.dot(forward))
    }
    // The star chart follows the same depths, so it moves with the lights when the camera sways.
    instruments.resize(w, h)
    instruments.chart?.set(starChart(eventPlaces, view).map(({ from, to, line }) => ({ from, to, line: line.map(({ x, y, depth }) => {
      at.set(x * 2 - 1, 1 - y * 2, .5).unproject(still).sub(still.position).normalize()
      return still.position.clone().addScaledVector(at, depth / at.dot(forward))
    }) })))
    passage.resize(width, height)
    viewer.resize()
  }

  // ---- one cursor for the mouse and the index finger
  let over = null, hintTimer, chosen = null, touch = null
  const cursor = $('cursor'), ring = restingCursor(cursor, () => $('hand').getAttribute('aria-pressed') === 'true')
  function hint(text, seconds) {
    clearTimeout(hintTimer)
    $('hint').classList.toggle('on', !!text)
    if (text) $('hint').textContent = text
    $('hint').classList.toggle('opening', !line.started)
    if (seconds) hintTimer = setTimeout(() => $('hint').classList.remove('on'), seconds * 1000)
  }
  // Whose note is shown when they take turns: the light nearest to the last touch, before that the newest one.
  function choose() {
    const lit = events.filter(({ button }) => button.classList.contains('lit')), far = spot => Math.hypot(spot.x - touch.x, spot.y - touch.y)
    const focus = lit.find(({ button }) => button === document.activeElement)
    const next = focus ?? (touch && lit.length ? lit.reduce((a, b) => far(b) < far(a) ? b : a) : chosen)
    chosen?.button.classList.toggle('near', chosen === next)
    next?.button.classList.add('near')
    chosen = next
  }
  function aim(x, y) {
    if (Math.hypot(x - touch?.x, y - touch?.y) > 3) quiet = 0
    touch = { x, y }
    pointer.x = x / innerWidth
    pointer.y = y / innerHeight
    ring.move(x, y)
    const target = document.elementFromPoint(x, y)?.closest('button') ?? null
    if (target === over) return
    over?.classList.remove('targeted')
    target?.classList.add('targeted')
    over = target
    cursor.classList.toggle('over', !!target && target.id !== 'begin')
  }
  function pulse() {
    cursor.classList.add('click')
    setTimeout(() => cursor.classList.remove('click'), 160)
  }
  addEventListener('pointermove', event => {
    aim(event.clientX, event.clientY)
    if (event.pointerType === 'touch') cursor.classList.remove('on')
  })
  addEventListener('pointerdown', event => { touch = { x: event.clientX, y: event.clientY }; pulse() })
  document.documentElement.addEventListener('pointerleave', () => cursor.classList.remove('on'))

  // ---- story
  // The buttons and the music credit wait until the words stand.
  let clear = false
  document.querySelector('nav').inert = true
  function clearUp() {
    if (clear) return
    clear = true
    document.body.classList.remove('dawn')
    document.querySelector('nav').inert = false
  }
  function begin() {
    if (opened !== null) return
    if (!dawn.stands) return dawn.finish()              // too early to start: the click brings the words to their place
    opened = clock
    turn = 0
    if (!story.question) line.start()                   // the year stands already

    clearUp()
    music.start()
    hint('')
    $('begin').hidden = true
  }
  // Act 3 loads in small steps after the last photo, while acts 1 and 2 play, and takes over the screen in the black after them.
  let finale = null, act = null, onStage = false, resting = false
  // Shaders are made while the words simply stand there, or once the horse is on its way; not while something forms.
  const rest = async () => { resting = true; while (!onStage && !(dawn.stands && (opened === null || line.started))) await new Promise(next => setTimeout(next, 30)); resting = false }
  async function prepareFinale() {
    const { attach, createAct3 } = await import('./act3/index.js')
    act = await createAct3({ renderer, film: finish, base, story, budget, isMuted: () => music.audio.muted, ear: () => music.ear, rest })
    return () => { attach(act, story, pointer); act.start(); if (governor.scale < 1) act.thin(governor.scale); onStage = true }
  }
  document.addEventListener('act3', () => { (finale ??= prepareFinale()).then(go => go()).catch(fail) }, { once: true })
  async function openPhoto(spot) {
    if (viewer.open || line.held || passage.started) return
    line.held = true
    document.body.classList.add('viewing')
    spot.button.classList.remove('targeted')
    const slow = setTimeout(() => hint(story.texts.photoLoading), 700)
    try {
      await viewer.show(spot.event, spot.event.photo, () => ({ x: spot.x, y: spot.y, scale: .16 * spot.near, tilt: 0, opacity: 0 }))
      clearTimeout(slow)
      document.querySelector('main').inert = true
      viewer.from = spot
      $('close').focus({ preventScroll: true, focusVisible: false })
      hint('')
      opens.add(spot)
    } catch { clearTimeout(slow); line.held = false; document.body.classList.remove('viewing'); hint(story.texts.photoFailed, 6) }
  }
  function closePhoto() {
    if (!viewer.open) return
    viewer.close()
    hint('')
  }
  function enter() {
    if (passage.started || line.held || $('arrow').disabled) return
    passage.start()
    ring.hide()
    hint('')
    $('arrow').disabled = true
    for (const { button } of events) button.disabled = true
    document.body.classList.add('leaving')
  }
  $('arrow').onclick = enter
  $('arrow').setAttribute('aria-label', story.texts.next)
  $('begin').onclick = begin
  $('viewer').onclick = closePhoto
  addEventListener('keydown', event => {
    if (event.key === 'Escape') closePhoto()
    // The words answer to these keys without having been chosen first.
    if ((event.key === 'Enter' || event.key === ' ') && opened === null && !event.repeat && !document.activeElement?.closest('button')) { event.preventDefault(); begin() }
  })
  $('begin').setAttribute('aria-label', story.question || story.year)
  document.title = `${story.year} → ${Number(story.year) + 1}`
  $('close').setAttribute('aria-label', story.texts.close)
  $('screen').setAttribute('aria-label', story.texts.fullscreen)
  $('screen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
  tracking($('hand'), story.texts, base, text => hint(text, line.started ? 5 : 0), result => {
    const x = result.x * innerWidth, y = result.y * innerHeight
    aim(x, y)
    if (!result.click) return
    pulse()
    document.elementFromPoint(x, y)?.closest('button, #viewer')?.click()
  })

  // ---- every frame
  let travel = 0, turn = -1                            // turn: seconds since the click on the words
  function advance(dt, now) {
    clock += dt
    music.update(dt)
    lens.uTime.value = clock
    const show = hero.uniforms.uShow.value = dawn.update(dt)
    if (show >= CLEAR) clearUp()
    if (turn >= 0) turn += dt
    if (turn >= TURN + HOLD) line.start()               // the year has stood for a moment and leaves by itself
    const before = line.shown, shown = line.update(dt)
    const since = line.clock ?? -1, dash = passage.started ? passage.dash : null, pace = dash ? dash.pace : 1
    for (let i = before; i < shown; i++) lights.uniforms.uAge.value[i] = 0
    travel += dt * STRIDE * pace * (dash ? dash.treadmill : 1)
    if (!passage.touched) horse.update(dt * (horse.clip === 'run' ? pace : 1))
    hero.uniforms.uSince.value = since
    hero.uniforms.uTurn.value = turn
    hero.uniforms.uStood.value = story.question ? turn < 0 ? -9 : turn - TURN : show - STANDS
    title.uniforms.uGo.value = story.question ? turn : since
    hero.uniforms.uPace.value = road.uniforms.uPace.value = pace
    road.uniforms.uTravel.value = travel
    road.uniforms.uGrow.value = smooth(.9, 3.2, since)
    horse.mesh.material.opacity = smooth(1.9, 2.5, since)
    horse.mesh.visible = since > 1.9 && !passage.touched
    if (since > 1.6 && title.objects[0].visible) { for (const object of title.objects) object.visible = false; title.dispose() }
    if (since < 0) lens.uDim.value = .5
    else if (!passage.touched) lens.uDim.value += ((line.held ? .72 : 1) - lens.uDim.value) * (1 - Math.exp(-dt * 4))

    pointer.sx += (pointer.x - .5 - pointer.sx) * (1 - Math.exp(-dt * 2))
    pointer.sy += (pointer.y - .5 - pointer.sy) * (1 - Math.exp(-dt * 2))
    const sway = reduced ? 0 : 1, push = 1 - smooth(0, 3, since)
    camera.position.set(
      eye.x + sway * (pointer.sx * .42 + .07 * Math.sin(clock * .21)), eye.y + sway * (-pointer.sy * .16 + .04 * Math.sin(clock * .17)),
      eye.z - .55 * push * sway + .08 * Math.sin(clock * .13) * sway)
    camera.lookAt(look)
    camera.updateMatrixWorld()
    if (show < STANDS + 1 || since < 0) {               // the light of the point wakes the night
      const wake = smooth(BORN - .1, STANDS + .3, show)
      sky.uPoint.value.copy(hero.uniforms.uCentre.value).sub(camera.position).normalize()
      sky.uWake.value.set(reduced || wake === 1 ? 9 : 1.9 * wake, reduced ? wake : Math.min(1, wake * 1.6))
      finish.grain.value = wake
    }
    lens.uFocus.value = camera.position.distanceTo(path.horse)
    sky.uShift.value.set(pointer.sx * sway, pointer.sy * sway)
    Object.assign(instruments.uniforms.uLean.value, { x: pointer.sx * sway, y: pointer.sy * sway })
    if (since < .5) {                                   // where the pointer meets the plane of the year
      at.set(pointer.sx * 2, -pointer.sy * 2, .5).unproject(camera).sub(camera.position)
      at.multiplyScalar(-camera.position.z / at.z).add(camera.position)
      hero.uniforms.uPoint.value.set(at.x, at.y, sway * Math.min(1, Math.hypot(pointer.sx, pointer.sy) * 12))
    }
    instruments.update(dt, since, events.map(({ i }) => lights.uniforms.uAge.value[i]), passage.started)
    const settled = line.shown === order.length && lights.uniforms.uAge.value.every(age => age > 2.2), wanted = settled && !line.held && !passage.started
    // Without a word: after a few quiet seconds the next light, and then the arrow, breathe a little.
    quiet = line.held || passage.started ? 0 : quiet + dt
    const breath = quiet > 3.5 ? .5 - .5 * Math.cos((quiet - 3.5) * 2.1) : 0, next = events.find(spot => !opens.has(spot) && spot.button.classList.contains('lit'))
    const there = passage.point(dt, wanted, over === $('arrow') || document.activeElement === $('arrow') || breath > .5)
    Object.assign($('arrow').style, passage.area)
    $('arrow').disabled = !wanted || there < .6
    passage.update(dt, look)
    if (road.uniforms.uDeep.value > 0) {                // where it stands on the road
      const way = horse.group.getWorldDirection(at), p = horse.group.position
      horse.tread(road.uniforms.uHoof.value)
      road.uniforms.uBody.value.set(p.x, p.z, way.x, way.z)
      horse.centre(hero.uniforms.uChest.value).add(p)
    }

    for (const spot of spots) {
      const age = lights.uniforms.uAge.value
      if (age[spot.i] < 0) continue
      age[spot.i] += dt
      // The core, rings and hit target share the same gentle drift from the first frame.
      const home = lights.uniforms.uHome.value[spot.i].copy(lights.homes[spot.i])
      home.y += .05 * Math.sin(clock * .5 + spot.i * 2.1)
      if (!spot.button) continue
      const hover = lights.uniforms.uHover.value, wanted = spot.button === over || spot.button === document.activeElement || spot === chosen && document.body.classList.contains('taking-turns') ? 1 : spot === next ? .75 * breath : 0
      hover[spot.i] += (wanted - hover[spot.i]) * (1 - Math.exp(-dt * 9))
      at.copy(home)
      const depth = at.distanceTo(camera.position)
      at.project(camera)
      spot.x = (at.x + 1) / 2 * innerWidth
      spot.y = (1 - at.y) / 2 * innerHeight
      spot.near = Math.min(1.25, Math.max(.45, 9 / depth))
      spot.button.style.transform = `translate3d(${spot.x}px,${spot.y}px,0)`
      if (age[spot.i] < WAKE) continue
      if (!reduced) { const day = runningDate(spot.day, age[spot.i] - WAKE); if (spot.date.textContent !== day) spot.date.textContent = day }
      if (!spot.button.classList.contains('lit')) {
        spot.button.disabled = false
        spot.button.classList.add('lit')
        chosen?.button.classList.remove('near')
        chosen = spot; touch = null
      }
    }
    choose()
    viewer.look(pointer.sx * sway, pointer.sy * sway)
    if (viewer.frame(now)) {
      line.held = false
      document.body.classList.remove('viewing')
      document.querySelector('main').inert = false
      viewer.from.button.focus({ preventScroll: true, focusVisible: false })
      viewer.from.button.blur()
    }
  }
  let last
  const draw = () => finish.render(scene, camera, clock)

  function frame(now) {
    const elapsed = now - (last ?? now)
    last = now
    requestAnimationFrame(frame)
    if (devicePixelRatio !== pixels) resize()          // moved to another monitor: the same size, and no event
    if (onStage) {
      act.update(Math.min(elapsed, 50) / 1000)
      act.draw()
      if (!params.has('fixed') && governor.frame(elapsed)) act.thin(governor.scale)
      return
    }
    advance(Math.min(elapsed, 50) / 1000, now)
    draw()
    // Fewer sparks before anything else: the timing never changes.
    if (!params.has('fixed') && governor.frame(elapsed)) { road.thin(governor.scale); passage.thin(governor.scale); hero.thin(Math.max(.5, governor.scale)) }
  }
  await Promise.all([document.fonts.load('400 20px ' + creditFont(story.credit), story.credit), document.fonts.load(`${LINE_WEIGHT} 20px ${LINE_FONT}`, story.question)]).catch(() => {})
  addEventListener('resize', resize)
  resize()
  passage.warm(draw)
  await new Promise(done => setTimeout(done, 40))      // the loading page breathes once after this work, before it opens
  if (params.has('review')) {
    window.film = {
      get act() { return act }, get onStage() { return onStage }, get resting() { return resting }, music, passage, camera, fade: finish.fade, advance, draw, line, lens, lights, horse, governor, renderer, road, hero, events, spots,
      instruments, toScreen: i => { const p = lights.homes[i].clone().project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight] },
      get opened() { return opened }, dawn, credit: story.credit, question: story.question, resume() { last = undefined; requestAnimationFrame(frame) }, BORN, CLEAR, STANDS, TURN, HOLD, get turn() { return turn }, hover: n => lights.uniforms.uHover.value[events[n].i], skip(seconds) { for (let t = 0; t < seconds; t += 1 / 60) advance(1 / 60, performance.now()) },
    }
  }
  await window.openingDone?.()                         // a loading sign, if there was one, goes out first; then the black
  document.body.classList.add('ready')
  requestAnimationFrame(frame)
  // The opening is there. Now everything it did not need: the music, then the photos one after the other.
  music.load()
  for (const { event } of events) await new Promise(done => Object.assign(new Image(), { onload: done, onerror: done, src: event.photo }))
  finale ??= prepareFinale()
  finale.catch(() => { finale = null })                // the cue of act 3 tries once more
}

const start = params.get('act') === '3' ? () => import('./act3/index.js').then(act => act.review(base, params)) : film
start().catch(fail)
function fail(error) {
  console.error(error)
  window.openingFailed?.(/webgl/i.test(error) ? 'old' : 'net')
}
