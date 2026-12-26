// The film's Chinese fonts with nothing but the characters it shows, as one small style sheet.
// The installed font comes in about a hundred slices per weight, listed in the studio's own style sheet: open the ones
// that are needed, keep the glyphs that are needed, and put them back in the same order.
import { compress, decompress } from 'woff2-encoder'
import { subsetFont } from './font-subset.js'

const inside = (range, point) => range.some(([from, to]) => point >= from && point <= to)
function slices(family) {
  const list = []
  const visit = rules => {
    for (const rule of rules) {
      if (rule.styleSheet) visit(rule.styleSheet.cssRules)
      if (!(rule instanceof CSSFontFaceRule) || !rule.style.getPropertyValue('font-family').includes(family)) continue
      const sheet = rule.parentStyleSheet.href ?? location.href, url = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))[1]
      const range = rule.style.getPropertyValue('unicode-range').split(',').map(part => {
        const [from, to] = part.trim().replace(/^u\+/i, '').split('-')
        return [parseInt(from.replaceAll('?', '0'), 16), parseInt((to ?? from).replaceAll('?', 'f'), 16)]
      })
      list.push({ url: new URL(url, sheet).href, weight: rule.style.getPropertyValue('font-weight'), range })
    }
  }
  for (const sheet of document.styleSheets) visit(sheet.cssRules)
  return list
}
function base64(bytes) {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}

// `text`: everything the film can show. `title`: the words that are made of particles, in a heavier weight.
export async function fontsFor(text, title = '') {
  const family = 'Noto Serif SC', all = slices(family)
  const needed = new Map()                       // slice -> its characters
  for (const [weight, letters] of [['300', text], ['400', text], ['600', title]]) {
    const own = all.filter(slice => slice.weight === weight), points = [...new Set(letters)].map(letter => letter.codePointAt(0)).filter(point => point >= 32)
    for (const point of points) {
      const fits = own.filter(slice => inside(slice.range, point)), slice = fits.find(slice => needed.has(slice)) ?? fits.at(-1)
      if (slice) needed.set(slice, [...needed.get(slice) ?? [], point])
    }
  }
  const faces = []
  for (const [slice, own] of needed) {
    const answer = await fetch(slice.url)
    if (!answer.ok) throw new Error(slice.url)
    const small = await compress(await subsetFont(await decompress(new Uint8Array(await answer.arrayBuffer())), own))
    faces.push(`@font-face{font-family:'${family}';font-weight:${slice.weight};src:url(data:font/woff2;base64,${base64(small)}) format('woff2');unicode-range:${own.map(point => 'U+' + point.toString(16)).join()}}`)
  }
  if (!faces.length) throw new Error('no font')
  return faces.join('\n')
}
