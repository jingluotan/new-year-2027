import test from 'node:test'
import assert from 'node:assert/strict'
import { AHEAD, ARROW, CONTACT, CUE, FLIGHT, JOIN, LEAP, MOUTH, dash, deep, rush, rushDistance, sinceLeft, speedAt, winding } from '../src/act2.js'

test('the lights leave one after another and are all gone before the horse arrives', () => {
  for (let i = 1; i < 14; i++) assert.ok(sinceLeft(i, 3) < sinceLeft(i - 1, 3))
  assert.ok(sinceLeft(0, 0) < 0, 'nothing leaves before the click')
  assert.ok(sinceLeft(13, LEAP) > FLIGHT)
})

test('the arrow leaves with the lights and the road curls only after the first turn', () => {
  assert.ok(sinceLeft(2, ARROW) > 0 && sinceLeft(3, ARROW) < 0)
  const first = FLIGHT - sinceLeft(0, 0)
  assert.deepEqual(winding(first), { close: 0, roll: 0, travel: first, helix: 1 })
  let previous = winding(0)
  for (let i = 1; i <= LEAP * 60; i++) {
    const now = winding(i / 60)
    assert.ok(now.travel > previous.travel && now.close >= previous.close && now.roll >= previous.roll)
    previous = now
  }
  assert.equal(previous.roll, 1)
  assert.equal(previous.close, 1)
  // Even with ten photos and eight blanks, the last light reaches the end of the 62 m wall.
  const q = sinceLeft(17, previous.travel) - JOIN
  assert.ok(23 + 39 * (q - 1) >= 62)
})

test('the tilted helix holds for the first turns and aligns with the tube before takeoff', () => {
  assert.ok(JOIN < FLIGHT)
  assert.equal(winding(2.7).helix, 1)
  assert.equal(winding(LEAP - .1).helix, 0)
  for (let t = 3; t < LEAP; t += 1 / 60) {
    const change = winding(t).helix - winding(t + 1 / 60).helix
    assert.ok(change >= 0 && change < .01)
  }
})

test('the horse speeds up without a jerk and leaps before it enters the tunnel', () => {
  assert.equal(dash(0).along, 0)
  assert.equal(dash(0).pace, 1)
  assert.ok(dash(1 / 60).along > 0 && dash(1).along * AHEAD > .1, 'leave the starting mark on the first stride')
  assert.equal(dash(MOUTH).along, 1)
  assert.ok(LEAP < MOUTH)
  let before = dash(0), speed = 0
  for (let t = 1 / 60; t <= MOUTH; t += 1 / 60) {
    const now = dash(t), step = now.along - before.along
    assert.ok(step >= speed - 1e-9, 'never slower than a moment ago')
    assert.ok(now.pace >= before.pace && now.treadmill <= before.treadmill)
    speed = step
    before = now
  }
})

test('from the leap to the light it takes 3 to 3.5 s, without a jerk at the mouth or at the burst', () => {
  assert.ok(CONTACT - LEAP >= 3 && CONTACT - LEAP <= 3.5)
  for (const reduced of [false, true]) {
    const before = (dash(MOUTH).along - dash(MOUTH - .01).along) * AHEAD / .01
    assert.equal(deep(MOUTH, reduced), 0)
    assert.ok(Math.abs(speedAt(MOUTH, reduced) - before) < .4)
    assert.ok(Math.abs(rush(0, speedAt(CONTACT, reduced)) - speedAt(CONTACT, reduced)) < 1e-9)
    for (let t = MOUTH; t < CONTACT; t += .05) {
      const change = speedAt(t + .05, reduced) - speedAt(t, reduced)
      assert.ok(reduced ? change <= 1e-6 && speedAt(t, reduced) > 5 : change >= -1e-6, 'the tunnel only gets faster; calmer with less motion')
    }
  }
})

test('the rush only slows down, and it is quiet before the words', () => {
  for (let T = 0; T < 5; T += .02) assert.ok(rush(T + .02, 30) <= rush(T, 30))
  assert.ok(rush(CUE.gather - 1, 30) < .01)
})

test('the sparks aim at the final depth of the falling field in both motion modes', () => {
  for (const reduced of [false, true]) {
    const speed = speedAt(CONTACT, reduced)
    let distance = 0
    for (let t = .0005; t < CUE.gather; t += .001) distance += rush(t, speed) * .001
    assert.ok(Math.abs(rushDistance(speed) - distance) < 1e-5)
  }
})

test('the question comes half a second later, the last line can be read, then .7 s of black', () => {
  assert.ok(Math.abs(CUE.ask - CUE.end - .5) < 1e-9)
  assert.ok(CUE.turn - CUE.ask >= 1.2)
  assert.ok(CUE.leave - CUE.line >= 3.5, 'nine characters need a few seconds')
  assert.ok(CUE.leave - CUE.gold >= 1.5, 'and a moment in gold')
  assert.ok(Math.abs(CUE.act3 - CUE.dark - .7) < 1e-9)
})
