import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { REST, restingCursor } from '../src/cursor.js'

test('the round cursor rests after 2.5 s, comes back with a movement and stays while the hand is in use', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const names = new Set(), cursor = { style: {}, classList: { add: name => names.add(name), remove: name => names.delete(name) } }
  let busy = false
  const ring = restingCursor(cursor, () => busy), on = () => names.has('on')
  ring.move(10, 10); mock.timers.tick(REST - 1); assert.ok(on())
  ring.move(11, 10); mock.timers.tick(REST - 1); assert.ok(on())
  mock.timers.tick(1); assert.ok(!on())
  ring.move(11, 10); assert.ok(!on(), 'the same place again is no movement')
  ring.move(12, 10); assert.ok(on())
  ring.hide(); assert.ok(!on())
  busy = true; ring.move(13, 10); ring.hide(); mock.timers.tick(REST * 3); assert.ok(on())
  busy = false; mock.timers.tick(REST); assert.ok(!on())
  mock.timers.reset()
})
