import { fetchFile, fetchJson } from './fetch.js'

// Everything the viewer reads or sees as a memory comes from public/story.json.
// The studio writes the same file, so nothing here may depend on the sample content.
// closingLine: string. leftCard, rightCard: arrays of lines; an empty array leaves that side of the sky empty.
// fonts: written by the export, a style sheet with exactly the characters of this film.
export async function loadStory(folder) {
  const data = await fetchJson(folder + 'story.json')
  if (data.fonts) await styles(folder + data.fonts)
  else await import('./all-fonts.css')
  if (new URLSearchParams(location.search).has('preview')) {
    const { previewStory } = await import('./draft.js')
    const draft = await previewStory(data, folder).catch(() => null)
    if (draft) return readStory(draft)
  }
  return readStory(data, folder)
}

// Without its font the film still runs, in the font of the device.
async function styles(url) {
  const bytes = await fetchFile(url).catch(() => null)
  if (bytes) document.head.append(Object.assign(document.createElement('style'), { textContent: new TextDecoder().decode(bytes) }))
}

// What a story from before has none of. An empty text means: not shown.
export const DEFAULTS = { question: '准备好新的一年了吗？', producer: 'jingluoyun', welcome: '欢迎来到' }, PRODUCED = '出品'

// The film is signed "name 出品". Without a name there is no credit; who writes 出品 into the name does not get it twice.
export function creditOf(producer) {
  const name = (producer ?? '').replace(/\s+/g, ' ').trim().replace(/\s*出品$/, '')
  return name && `${name} ${PRODUCED}`
}

export function readStory(data, folder = '') {
  const events = data.events
    .filter(event => event.photo && event.note)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(event => ({ ...event, photo: folder + event.photo }))
  // Older stories carry a title, a line below it, a click line and hint lines: none of them is shown any more.
  const { title, titleLine, titleOpen, ...rest } = { ...DEFAULTS, ...data }
  return { closingLine: '', leftCard: [], rightCard: [], ...rest, question: rest.question.trim(), welcome: rest.welcome.trim(), credit: creditOf(rest.producer), texts: { next: '继续往前走', ...data.texts }, events, blankLights: data.blankLights ?? 8 }
}

export function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number)
  return `${year}年${month}月${day}日`
}
