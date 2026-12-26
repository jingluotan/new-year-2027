// The finished website as one ZIP: the built film without the studio, plus this story and its photos.
// The build writes film-files.json, the list of everything the film needs (see vite.config.js).
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate'
import { readPhoto, toStory } from './draft.js'
import { fontsFor } from './studio-fonts.js'

const ASCII = String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i))

export async function exportFilm(draft, folder, progress) {
  const list = await fetch(folder + 'film-files.json').then(answer => answer.ok ? answer.json() : null).catch(() => null)
  if (!list) throw new Error('not built')
  const parts = []
  let finished, failed
  const result = new Promise((done, stop) => { finished = done; failed = stop })
  const zip = new Zip((error, data, last) => {
    if (error) return failed(error)
    parts.push(data)
    if (last) finished(new Blob(parts, { type: 'application/zip' }))
  })
  const add = (name, bytes) => {
    const entry = /\.(html|js|css|json|txt|glb|wasm)$/.test(name) ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name)
    zip.add(entry)
    entry.push(bytes, true)
  }
  const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer())

  const base = await (await fetch(folder + 'story.json')).json(), names = new Map()
  const story = toStory(base, draft, event => {
    const name = `photos/${String(names.size + 1).padStart(2, '0')}.jpg`
    names.set(event.photo, name)
    return name
  })
  const total = list.length + names.size
  let count = 0
  for (const [photo, name] of names) {
    const blob = photo.sample ? await (await fetch(folder + photo.sample)).blob() : await readPhoto(photo.id)
    if (!blob) throw new Error('photo missing')
    add(name, await bytesOf(blob))
    progress(++count / total)
  }
  let shown = JSON.stringify(story)               // every character the film can show
  // A few at a time: quick, and never the whole film in flight at once.
  const waiting = [...list]
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (waiting.length) {
      const name = waiting.shift(), answer = await fetch(folder + name)
      if (!answer.ok) throw new Error(name)
      const bytes = await bytesOf(await answer.blob())
      // The film's own words are in its scripts and its page.
      if (/\.(js|html)$/.test(name)) shown += (new TextDecoder().decode(bytes).match(/[\u2010-\u203b\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/g) ?? []).join('')
      add(name, bytes)
      progress(++count / total)
    }
  }))
  story.fonts = 'fonts/words.css'
  add(story.fonts, strToU8(await fontsFor(ASCII + shown, story.question)))
  add('story.json', strToU8(JSON.stringify(story, null, 2)))
  zip.end()
  return result
}
