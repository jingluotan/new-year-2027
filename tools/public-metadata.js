// Only inspect metadata. Pixels, compressed audio and mesh bytes can look like words by chance.
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { extname } from 'node:path'

// These inputs have no user-editable tags. Review the font name tables and the model
// and numeric archives again before accepting any replacement.
const reviewed = new Map([
  ['demo.webp', '2424327568bf7a69e4c5203fd8045026fbfd3f3371d24e4435c872f0e50596b2'],
  ['public/fonts/cormorant.woff2', 'd80df8ff5aecd299a61549f9e29ab1ed0b9b05f4ea71d50fe978e07d5240b235'],
  ['public/fonts/numerals.woff2', '4eaaf5fdd29b10b5e01f3d8bb4ea1da1a856f45feb299b03c8646be393604f9f'],
  ['public/fonts/hanzi-medians.bin', '8d3ede4ef2f0fd8bffea02cfc181a3e1a4236211d2ed8981225a4fbb94e863cb'],
  ['public/vision/hand_landmarker.task', 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'],
  ['models/words.npz', '0f83768a15ef68be67409ce006bc75ab3d68b24055b3320a430ef54446308350'],
])

function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

// Camera metadata may contain GPS coordinates and thumbnails even if no name matches.
// Reject whole EXIF, XMP and IPTC blocks rather than attempting to redact them.
function jpeg(data) {
  check(data.readUInt16BE() === 0xffd8, 'Invalid JPEG')
  const tags = []
  for (let pos = 2; pos < data.length;) {
    const marker = data.readUInt16BE(pos)
    if (marker === 0xffda || marker === 0xffd9) return tags
    const size = data.readUInt16BE(pos + 2)
    check(size >= 2 && pos + size + 2 <= data.length, 'Invalid JPEG marker')
    const value = data.subarray(pos + 4, pos + size + 2)
    if (marker === 0xfffe) tags.push(value.toString())
    if (marker >= 0xffe0 && marker <= 0xffef) {
      const jfif = marker === 0xffe0 && size === 16 && value.toString('ascii', 0, 5) === 'JFIF\0'
      const profile = marker === 0xffe2 && value.toString('ascii', 0, 12) === 'ICC_PROFILE\0'
      check(jfif || profile, 'Remove JPEG EXIF, XMP or other application metadata')
    }
    pos += size + 2
  }
  throw new Error('Incomplete JPEG')
}

function png(data) {
  check(data.toString('hex', 0, 8) === '89504e470d0a1a0a', 'Invalid PNG')
  const tags = []
  for (let pos = 8; pos < data.length;) {
    const size = data.readUInt32BE(pos), type = data.toString('ascii', pos + 4, pos + 8)
    const value = data.subarray(pos + 8, pos + 8 + size)
    pos += size + 12
    check(pos <= data.length, 'Invalid PNG chunk')
    check(type !== 'eXIf', 'Remove PNG EXIF')
    if (type === 'IEND') return tags
    if (!['tEXt', 'iTXt', 'zTXt'].includes(type)) continue
    const key = value.indexOf(0)
    check(key > 0, 'Invalid PNG keyword')
    tags.push(value.toString('latin1', 0, key))
    let start = key + 1
    const compressed = type === 'zTXt' || (type === 'iTXt' && value[start] === 1)
    if (type === 'zTXt') start++
    if (type === 'iTXt') {
      start += 2
      for (let i = 0; i < 2; i++) {
        const end = value.indexOf(0, start)
        check(end >= start, 'Invalid PNG text')
        tags.push(value.toString('utf8', start, end))
        start = end + 1
      }
    }
    const text = value.subarray(start)
    const bytes = compressed ? inflateSync(text, { maxOutputLength: 8 * 1024 * 1024 }) : text
    tags.push(bytes.toString('utf8'), bytes.toString('latin1'))
  }
  throw new Error('Incomplete PNG')
}

function syncSize(data, pos) {
  let size = 0
  for (const n of data.subarray(pos, pos + 4)) {
    check(n < 128, 'Invalid ID3 size')
    size = size * 128 + n
  }
  return size
}

function id3(data) {
  const tags = []
  if (data.subarray(-128, -125).toString() === 'TAG') {
    const block = data.subarray(-125)
    for (const i of [0, 30, 60, 94]) tags.push(block.toString('latin1', i, i + 30))
  }
  check(data.subarray(-32, -24).toString() !== 'APETAGEX', 'Remove APE tags')
  if (data.toString('ascii', 0, 3) !== 'ID3') return tags
  const v = data[3], end = 10 + syncSize(data, 6)
  check([3, 4].includes(v) && !data[5] && end <= data.length, 'Unsupported ID3 header')
  for (let pos = 10; pos < end && data[pos];) {
    const name = data.toString('ascii', pos, pos + 4)
    const size = v === 4 ? syncSize(data, pos + 4) : data.readUInt32BE(pos + 4)
    check(size && pos + 10 + size <= end && !data[pos + 9], 'Invalid or encoded ID3 frame')
    const value = data.subarray(pos + 10, pos + 10 + size)
    pos += 10 + size
    check(/^(T...|W...|COMM|USLT)$/.test(name), 'Remove non-text ID3 frames')
    if (name.startsWith('W') && name !== 'WXXX') tags.push(value.toString('latin1'))
    else {
      const start = ['USLT', 'COMM'].includes(name) ? 4 : 1
      const encoding = ['latin1', value[start] === 0xfe ? 'utf-16be' : 'utf-16le', 'utf-16be', 'utf-8'][value[0]]
      check(encoding, 'Invalid ID3 text encoding')
      tags.push(new TextDecoder(encoding).decode(value.subarray(start)))
    }
  }
  return tags
}

export function publicText(name, data) {
  if (reviewed.has(name)) {
    check(createHash('sha256').update(data).digest('hex') === reviewed.get(name), 'Review replacement binary')
    return ''
  }
  switch (extname(name)) {
    case '.jpg': case '.jpeg': return jpeg(data).join('\n')
    case '.png': return png(data).join('\n')
    case '.mp3': return id3(data).join('\n')
    case '.glb': {
      check(data.toString('ascii', 0, 4) === 'glTF' && data.toString('ascii', 16, 20) === 'JSON', 'Invalid GLB')
      const end = 20 + data.readUInt32LE(12)
      check(end <= data.length, 'Invalid GLB JSON length')
      const json = data.toString('utf8', 20, end)
      return JSON.stringify(JSON.parse(json))
    }
    default: {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
      check(!text.includes('\0'), 'Unrecognised binary file')
      return text
    }
  }
}
