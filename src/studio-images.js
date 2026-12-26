// A photo from a phone or camera becomes an upright JPG of at most 2000 px. Nothing leaves the browser,
// and drawing it again also drops the place where it was taken.
const LARGEST = 2000

export async function preparePhoto(file) {
  const head = new DataView(await file.slice(0, 256 * 1024).arrayBuffer())
  let picture
  try { picture = await createImageBitmap(file, { imageOrientation: 'from-image' }) }
  catch { throw new Error(isHeic(head) ? 'heic' : 'unreadable') }
  const scale = Math.min(1, LARGEST / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  const paint = canvas.getContext('2d')
  paint.fillStyle = '#f3f1ec'          // behind transparent PNG and WebP
  paint.fillRect(0, 0, canvas.width, canvas.height)
  paint.imageSmoothingQuality = 'high'
  paint.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .86))
  if (!blob) throw new Error('unreadable')
  return { blob, date: takenOn(head) ?? dayOf(new Date(file.lastModified)) }
}

export const dayOf = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')

function isHeic(view) {
  const text = (at, length) => String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(at + i)))
  return view.byteLength > 12 && text(4, 4) === 'ftyp' && /^(hei|hev|mif|msf)/.test(text(8, 4))
}

// The day a JPG was taken, from its EXIF block (DateTimeOriginal), or null.
export function takenOn(view) {
  try {
    if (view.getUint16(0) !== 0xffd8) return null
    for (let at = 2; at < view.byteLength - 4;) {
      const marker = view.getUint16(at), size = view.getUint16(at + 2)
      if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966) return readExif(view, at + 10)
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null
      at += 2 + size
    }
  } catch { /* cut off or damaged: the file date will do */ }
  return null
}

function readExif(view, start) {
  const little = view.getUint16(start) === 0x4949
  const u16 = at => view.getUint16(at, little), u32 = at => view.getUint32(at, little)
  const find = (folder, tag) => {
    for (let i = 0, count = u16(folder); i < count; i++) if (u16(folder + 2 + i * 12) === tag) return u32(folder + 2 + i * 12 + 8)
  }
  const details = find(start + u32(start + 4), 0x8769)
  const at = details && find(start + details, 0x9003)
  if (!at) return null
  const text = String.fromCharCode(...Array.from({ length: 10 }, (_, i) => view.getUint8(start + at + i)))
  return /^(19|20)\d\d:[01]\d:[0-3]\d$/.test(text) ? text.replaceAll(':', '-') : null
}
