import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { privacyCheck } from '../tools/export-public.js'
import { publicText } from '../tools/public-metadata.js'

const check = privacyCheck('Sample.Secret\n/\\bexample-team\\b/\n')
const secret = Buffer.from('sample.secret')
const join = (...parts) => Buffer.concat(parts.map(x => Buffer.from(x)))
function size(n) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}

test('the private list is mandatory, case-insensitive and supports literal punctuation', () => {
  assert.throws(() => privacyCheck('\n  '), /Empty/)
  assert.throws(() => privacyCheck('one\n/[/'), /:2: invalid pattern/)
  assert.equal(check('Sample\\u002eSecret'), 'private term')
  assert.equal(check('SampleXSecret'), undefined)
  assert.equal(check('rem Sample.Secret'), 'private term')
  assert.equal(check('// EXAMPLE-TEAM'), 'private term')
  assert.equal(check(['person', 'example.org'].join('@')), 'email address')
  assert.equal(check(['123+example', 'users.noreply.github.com'].join('@')), undefined)
  for (const slash of ['/', '\\', '\\\\']) {
    assert.equal(check(['D:', 'Users', 'someone'].join(slash)), 'Windows user directory')
  }
})

test('JPEG comments and EXIF are checked before the scan data', () => {
  const start = [255, 216], scan = [255, 218]
  assert.equal(publicText('photo.jpg', join(start, scan, secret)), '')
  assert.ok(check(publicText('photo.jpg', join(start, [255, 254, 0, secret.length + 2], secret, scan))))
  assert.throws(() => publicText('photo.jpg', join(start, [255, 225, 0, 8], 'Exif\0\0', scan)), /EXIF/)
})

test('PNG text includes compressed and international chunks, excluding image data', () => {
  const chunk = (name, bytes) => join(size(bytes.length), name, bytes, size(0))
  const png = (name, bytes) => publicText('art.png', join(Buffer.from('89504e470d0a1a0a', 'hex'), chunk(name, bytes), chunk('IEND', [])))
  assert.equal(png('IDAT', secret), '')
  assert.ok(check(png('tEXt', join('Credit\0', secret))))
  assert.ok(check(png('zTXt', join('Credit\0\0', deflateSync(secret)))))
  assert.ok(check(png('iTXt', join('Credit\0\x01\0en\0\0', deflateSync(secret)))))
})

test('ID3 tags and glTF metadata are checked independently of audio and mesh bytes', () => {
  const value = join([1, 255, 254], Buffer.from(secret.toString(), 'utf16le'))
  const frame = join('TPE1', size(value.length), [0, 0], value)
  assert.ok(check(publicText('music.mp3', join('ID3', [4, 0, 0], size(frame.length), frame))))
  assert.ok(check(publicText('music.mp3', join('TAG', secret, Buffer.alloc(125 - secret.length)))))
  assert.equal(publicText('music.mp3', secret), '')
  const glb = value => join('glTF', Buffer.alloc(8), size(value.length).reverse(), 'JSON', value, secret)
  assert.ok(check(publicText('model.glb', glb('{"asset":{"generator":"Sample.Secret"}}'))))
  assert.equal(check(publicText('model.glb', glb('{"asset":{}}'))), undefined)
})
