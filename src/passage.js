// Act 2: the arrow, the vortex, the leap, the run through the time tunnel, the burst and the three lines.
import { Vector3, Vector4 } from 'three'
import { AHEAD, ARROW, CONTACT, CUE, LEAP, MOUTH, dash, deep, rush, rushDistance, sinceLeft, smooth, speedAt, winding } from './act2.js'
import { createBurst } from './burst.js'
import { R, createTunnel, tubeAt } from './tunnel.js'

const FOCUS = 8, DISSOLVE = .14, OUT = .38     // seconds from contact until the horse and then the tunnel are gone

export const createSink = path => {
  const at = Math.min(.97, path.at + AHEAD / path.length), way = path.curve.getTangentAt(at).setY(0).normalize()
  const mouth = path.curve.getPointAt(at).setY(R)
  const tube = { uMouth: { value: mouth }, uWay: { value: way }, uEnd: { value: 60 },
    uSpin: { value: 0 }, uCalm: { value: 0 }, uRim: { value: 0 }, uHelix: { value: 0 }, uPitch: { value: new Vector3() } }
  return {
    at, mouth, way, tube, uniforms: tube,
  }
}

export async function createPassage({ scene, lens, path, sink, horse, hero, road, lights, sky, camera, still, budget, reduced, ending, film, music }) {
  // Five arms. The arrow supplies the last stream and splits to cover any lights hidden on a small screen.
  const sources = Array.from({ length: 5 * Math.ceil((lights.homes.length + 1) / 5) }, () => new Vector4())
  road.uniforms.uArrowArm.value = lights.homes.length % 5
  const tunnel = createTunnel(budget.road, lens, sink.tube, sources)
  sink.tube.uCalm.value = reduced ? 1 : 0
  const end = deep(CONTACT, reduced), last = speedAt(CONTACT, reduced)
  // The falling field travels at half the run-out speed. Aim at the settled depths to avoid wrapping mid-flight.
  const burst = await createBurst(hero, budget.hero, ending, lens, reduced, .5 * rushDistance(last))
  const world = [horse.group, ...hero.objects, ...road.objects, ...lights.objects, ...tunnel.objects]
  for (const part of [tunnel, burst]) scene.add(...part.objects)
  road.uniforms.uSinkAt.value = sink.at * path.length

  // Read the forward axis, since XYZ Euler y folds back after 90 degrees.
  const forward = horse.group.getWorldDirection(new Vector3())
  const facing = Math.atan2(forward.x, forward.z), straight = Math.atan2(sink.way.x, sink.way.z)
  const offset = path.horse.clone().sub(path.curve.getPointAt(path.at))
  const sway = new Vector3(), velocity = new Vector3()
  const spot = new Vector3(), side = new Vector3(), chase = new Vector3(), aim = new Vector3(), restLook = new Vector3(), up = new Vector3()
  const here = { floor: new Vector3(), way: new Vector3() }, behind = { floor: new Vector3(), way: new Vector3() }, ahead = { floor: new Vector3(), way: new Vector3() }
  const gap = (sink.at - path.at) * path.length
  sink.tube.uEnd.value = end + 9       // the walls go on a little behind the place where the horse becomes light
  let clock = null, shown = 0, touched = false, leapt = false, over = false, spin = 0, drift = 0, spoken = '', tall = false, swelled = false

  // The ground `q` metres behind the mouth of the tunnel; before it (negative) that is the road.
  function place(q, out) {
    if (q < 0) {
      const at = Math.max(0, sink.at + q / path.length)
      out.floor.copy(path.curve.getPointAt(at)); out.way.copy(path.curve.getTangentAt(at)).setY(0).normalize()
    } else {
      tubeAt(q, sink.mouth, sink.way, out.floor, out.way)
      out.floor.y -= R
    }
    return out
  }

  function touch() {
    touched = true
    camera.updateMatrixWorld()
    hero.uniforms.uDim = { value: 1 }
    burst.uniforms.uCore.value.copy(tunnel.uniforms.uGlowAt.value).applyMatrix4(camera.matrixWorldInverse)
    for (const object of burst.objects) object.visible = true
  }
  function say(text) {
    if (text === spoken) return
    spoken = text
    document.getElementById('ending').textContent = text
  }

  return {
    tunnel, burst, x: 0, y: 0, area: {}, get arrow() { return clock === null ? shown : 0 },
    get clock() { return clock },
    get after() { return clock === null ? -1 : clock - CONTACT },
    get started() { return clock !== null },
    get touched() { return touched },
    get over() { return over },
    get dash() { return dash(clock ?? 0) },
    start() { clock ??= 0 },
    thin(scale) { tunnel.thin(scale); burst.thin(scale) },

    // On the road itself, near its far end; closer on narrow screens, where the road leaves the picture sooner.
    resize(width, height) {
      tall = width / height < 1
      tunnel.uniforms.uAspect.value = width / height
      const u = road.uniforms, metre = 1 / path.length, wide = width / height >= 1.2, long = wide ? 13 : 5.6
      let along = .97
      const see = at => { spot.copy(path.curve.getPointAt(Math.min(1, at))); const far = spot.distanceTo(still.position); spot.project(still); return far }
      for (; along > path.at + (long + 1.5) * metre; along -= .003) if (see(along) < 30 && spot.x < (wide ? .62 : .86)) break
      u.uArrowLong.value = long
      u.uArrowGap.value = long / 2.9
      u.uArrowAt.value = along * path.length - long
      const arrow = path.curve.getPointAt(along - long * metre * .5, u.uArrowHome.value)
      sources.forEach((source, i) => {
        const light = lights.homes[i] && lights.uniforms.uBlank.value[i] < 2
        const p = light ? lights.homes[i] : arrow
        source.set(p.x, p.y, p.z, light ? -sinceLeft(i, 0) : ARROW)
      })
      // A generous area around it for the mouse and the finger.
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
      for (let i = 0; i <= 8; i++) {
        see(along - long * metre * i / 8)
        const x = (spot.x + 1) / 2 * width, y = (1 - spot.y) / 2 * height
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
      }
      this.x = (left + right) / 2; this.y = (top + bottom) / 2
      const w = Math.max(140, right - left + 60), h = Math.max(96, bottom - top + 70)
      this.area = { left: this.x - w / 2 + 'px', top: this.y - h / 2 + 'px', width: w + 'px', height: h + 'px' }
      burst.uniforms.uBlaze.value = (tall ? .75 : 1) * (reduced ? .55 : 1)
      burst.fit(2 * FOCUS * Math.tan(still.fov * Math.PI / 360) * still.aspect)
    },

    // The arrow is there when everything has appeared and no photo is open.
    point(dt, wanted, hover) {
      const u = road.uniforms, goal = wanted ? 1 : 0
      if (clock !== null) {
        u.uArrowLeft.value = clock - ARROW
        u.uArrow.value = shown * shown * (3 - 2 * shown) * (1 - smooth(.55, 1.05, u.uArrowLeft.value))
        return 0
      }
      shown += Math.sign(goal - shown) * Math.min(dt / (wanted ? 1.4 : .5), Math.abs(goal - shown))
      u.uArrow.value = shown * shown * (3 - 2 * shown)
      u.uArrowOver.value += ((hover ? 1 : 0) - u.uArrowOver.value) * (1 - Math.exp(-dt * 8))
      return shown
    },

    // Runs after the act 1 camera has been placed; `rest` is what that camera looks at.
    update(dt, rest) {
      if (over) return
      if (clock === null) {
        // Carry the camera's existing sway into the shot. A pointer move with
        // the click must not steer it a second time during the dolly.
        spot.subVectors(camera.position, still.position)
        if (dt > 0) velocity.subVectors(spot, sway).multiplyScalar(1 / dt)
        sway.copy(spot)
        return
      }
      clock += dt
      const { along, pace } = dash(clock), T = clock - CONTACT, inside = smooth(LEAP - .8, MOUTH + .7, clock)
      const metres = clock < MOUTH ? (along - 1) * gap : deep(Math.min(clock, CONTACT), reduced), speed = T < 0 ? speedAt(clock, reduced) : rush(T, last)
      if (T > 0) drift += speed * Math.min(dt, T)
      // Keep the gallop and depth silhouette while the first sparks leave the light.
      if (T < DISSOLVE) {
        if (touched) horse.update(dt * pace)
        lights.uniforms.uLeft.value.forEach((_, i, left) => { left[i] = sinceLeft(i, clock) })
        place(metres + drift, here)
        // Ease the initial offset from the road centreline out over the first strides.
        here.floor.addScaledVector(offset, 1 - smooth(0, 2.8, clock))
        horse.group.position.copy(here.floor)
        hero.uniforms.uDeep.value = road.uniforms.uDeep.value = 1 - smooth(0, 2.4, clock)
        const turn = smooth(0, LEAP - .5, clock)
        // Anticipate the bend by a fraction of a stride. The rounded corner
        // matches the straight road at -4 m and the tube tangent at +4 m.
        let heading = here.way
        if (Math.abs(metres) <= 4) heading = tubeAt((metres + 4) ** 2 / 16, sink.mouth, sink.way, spot, side)
        const yaw = metres < -4 ? facing + (straight - facing) * turn : Math.atan2(heading.x, heading.z)
        const bank = (reduced ? -.012 : -.044) * 4 * turn * (1 - turn)
        horse.group.rotation.set(-Math.asin(heading.y), yaw, bank, 'YXZ')
        horse.follow()
        hero.uniforms.uBack.value.copy(here.way).negate().setY(.12)
        // What shines on it: the colours of the walls, then the warm light it runs into.
        const near = smooth(MOUTH + .9, CONTACT, clock), lit = smooth(MOUTH - .55, MOUTH + .35, clock)
        hero.uniforms.uLit.value.set(1.3, .66, .045).multiplyScalar(lit).lerp(spot.set(2.4, 1.55, .42), near)
        road.uniforms.uHorse.value = sink.at + metres / path.length
        if (!leapt && clock >= LEAP) { leapt = true; horse.leap(() => dash(clock).pace) }
      }
      // The lights wind the walls. Nothing expands from the centre.
      spin += dt * (reduced ? .4 : 1) * (.55 + 1.9 * smooth(1, LEAP, clock) * (1 - .84 * smooth(LEAP - .6, MOUTH + .6, clock)))
      const { close, travel, roll, helix } = winding(clock), u = tunnel.uniforms
      for (const object of tunnel.objects) object.visible = T < OUT
      u.uClose.value = close
      u.uTravel.value = travel
      u.uSpin.value = spin
      u.uRim.value = smooth(.96, 1.78, clock)
      u.uHelix.value = helix
      // Keep the receding turns above the horse in portrait. x and y are
      // slopes relative to the road direction, z sets the radius scale.
      const slide = smooth(1.1, 4.5, clock) * (reduced ? .45 : 1)
      u.uPitch.value.set(tall ? .09 : .64 - .17 * slide, tall ? .55 - .09 * slide : .23, tall ? .87 : 1)
      u.uFlow.value += dt * (reduced ? .85 : 2.6) * smooth(.1, 4.6, clock)
      // Reduced motion already has a much slower camera. Its short strokes join the gold
      // threads without the long streaks of the full-speed run.
      u.uSpeed.value = speed * smooth(MOUTH, MOUTH + .42, clock)
      // Bring the light down to the pony's forehead for the last strides. The burst inherits
      // this exact centre. Keep the halo small as the distance to the lens halves.
      const meet = smooth(-.92, 0, T)
      tubeAt(end + 9 - 7.9 * meet + drift, sink.mouth, sink.way, u.uGlowAt.value, spot)
      u.uGlowAt.value.y -= (R - 2.12) * meet
      u.uSwell.value = (1 - .61 * meet) * (1 - .62 * smooth(-.08, .08, T))
      u.uGlow.value = (.30 + .60 * smooth(MOUTH, CONTACT, clock)) * smooth(LEAP + .5, MOUTH + .7, clock) * (1 - smooth(-.025, .095, T)) * (tall ? .74 : 1) * (reduced ? .78 : 1)
      road.uniforms.uPull.value = roll
      road.uniforms.uFar.value = smooth(MOUTH - 1.2, MOUTH - .2, clock)
      sky.uPulled.value = T < OUT ? clock : 0
      sky.uNight.value = T < OUT ? 1 - .75 * smooth(MOUTH - .2, MOUTH + .8, clock) : 1

      // The camera follows from behind and a little to the side, closes up at the leap, and goes in with the horse.
      // Track forward in both views so the camera arcs around the moving horse.
      const arc = Math.min(1, clock / (tall ? 3.7 : 5.2))
      const blend = 1 - (1 - arc) ** 3 * (1 + 3 * arc), narrow = tall ? .62 : 1
      if (T < OUT) {
        const back = (5.4 + (tall ? 2.2 : 1.5) * inside), beside = (4.7 + (1.75 - 4.7) * inside) * narrow, q = metres + drift
        place(q - back, behind)
        // A secant across the road bend avoids a kink in the lateral camera
        // offset when the trailing point crosses a spline knot.
        if (q - back < 5 && clock > 4.3) {
          place(q - back - 2, ahead)
          spot.copy(ahead.floor)
          place(q - back + 2, ahead)
          behind.way.lerp(spot.subVectors(ahead.floor, spot).normalize(), 1 - smooth(2, 5, q - back)).normalize()
        }
        place(q, ahead)
        side.set(-behind.way.z, 0, behind.way.x).normalize()
        chase.copy(behind.floor).addScaledVector(side, beside)
        chase.y += 2.0 + 1.15 * smooth(3.4, MOUTH, clock)
        u.uEye.value = q - back
        aim.copy(ahead.floor).setY(ahead.floor.y + 1.5 - .3 * inside)
        place(q + 11, ahead)
        aim.lerp(up.copy(ahead.floor).setY(ahead.floor.y + R * .82), .30 - .04 * inside)
        // Get behind the horse early on a narrow screen. The empty space it is heading
        // for belongs above it, with room to see both sides of the first turn.
        const watch = 1 - smooth(4.3, MOUTH, clock)
        if (watch > 0.) {
          spot.subVectors(sink.mouth, here.floor).setY(0).normalize()
          side.set(-spot.z, 0, spot.x)
          up.copy(here.floor).addScaledVector(spot, tall ? -11 : -7.7).addScaledVector(side, tall ? 1 : 4.55)
          up.y = tall ? 5.5 : 2.65
          chase.lerp(up, watch)
          up.copy(here.floor).addScaledVector(side, tall ? .65 : 2.1)
          up.y = tall ? 3.4 : 2.12
          aim.lerp(up, watch)
        }
        restLook.copy(rest)
        if (blend < 1) {
          spot.subVectors(here.floor, path.horse)
          camera.position.copy(still.position).add(sway).addScaledVector(velocity, .5 * (1 - Math.exp(-2 * clock))).add(spot)
          restLook.add(spot)
        }
        camera.position.lerp(chase, blend)
        camera.lookAt(restLook.lerp(aim, blend))
      }
      if (!touched && T >= 0) touch()
      const kick = reduced ? 0 : 9 * smooth(MOUTH - .6, CONTACT, clock) * (1 - smooth(.5, 3.0, T))
      camera.fov = still.fov + kick
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      lens.uScale.value = film.height * camera.projectionMatrix.elements[5] / 2
      if (music && !swelled && clock >= LEAP) { swelled = true; music.swell(1.3, CONTACT - LEAP) }
      if (T < DISSOLVE) lens.uFocus.value = camera.position.distanceTo(horse.group.position)
      if (!touched) return

      // ---- after the touch
      burst.update(T)
      horse.mesh.visible = T < DISSOLVE
      horse.mesh.material.opacity = 1 - smooth(.02, DISSOLVE, T)
      hero.uniforms.uDim.value = horse.mesh.material.opacity
      for (const object of hero.objects) object.visible = T < DISSOLVE
      // The tunnel stays behind us and goes out; later only the quiet sky comes back.
      if (T >= OUT) for (const object of world) object.visible = false
      lens.uDim.value = T < OUT ? (1 - smooth(0, OUT, T)) ** 2 : .8 * smooth(1.8, 4.2, T)
      film.fade.value = 1 - smooth(CUE.leave + .5, CUE.dark, T)
      say(T < CUE.end - .3 ? '' : T < CUE.ask - .1 ? ending[0] : T < CUE.turn ? ending[1] : T < CUE.dark ? ending[2] : '')
      if (T >= CUE.hush && music) { music.fadeOut(CUE.dark - CUE.hush); music = null }
      document.body.classList.toggle('dark', T >= CUE.leave + .4)
      if (T >= CUE.act3) {
        over = true
        for (const object of burst.objects) object.visible = false
        document.body.dataset.act = '3'
        // Act 3 begins here, out of black: listen for this event.
        document.dispatchEvent(new CustomEvent('act3'))
      }
    },

    // Draw everything once before the film starts, so nothing has to be prepared in the middle of it.
    warm(draw) {
      const all = [horse.mesh, ...tunnel.objects, ...burst.objects], before = all.map(object => object.visible)
      for (const object of all) object.visible = true
      draw()
      all.forEach((object, i) => { object.visible = before[i] })
    },
  }
}
