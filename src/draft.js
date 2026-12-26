// The studio's content. It lives only in this browser (IndexedDB); the film can read it for a preview.
const NAME = 'new-year-2027', DRAFT = 'draft', PHOTOS = 'photos'
export const MOST_LINES = 6

let opening
function open() {
  return opening ??= new Promise((done, failed) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(DRAFT); request.result.createObjectStore(PHOTOS) }
    request.onsuccess = () => done(request.result)
    request.onerror = () => { opening = undefined; failed(request.error) }
  })
}
async function run(stores, mode, work) {
  const store = await open()
  return new Promise((done, failed) => {
    const task = store.transaction(stores, mode)
    const request = work(name => task.objectStore(name))
    task.oncomplete = () => done(request?.result)
    task.onerror = task.onabort = () => failed(task.error)
  })
}

export const readDraft = () => run([DRAFT], 'readonly', store => store(DRAFT).get('story'))
export const writeDraft = draft => run([DRAFT], 'readwrite', store => store(DRAFT).put(draft, 'story'))
export const readPhoto = id => run([PHOTOS], 'readonly', store => store(PHOTOS).get(id))
export const writePhoto = (id, blob) => run([PHOTOS], 'readwrite', store => store(PHOTOS).put(blob, id))
export const removePhoto = id => run([PHOTOS], 'readwrite', store => store(PHOTOS).delete(id))
export const clearDraft = () => run([DRAFT, PHOTOS], 'readwrite', store => { store(DRAFT).clear(); store(PHOTOS).clear() })

export const lines = text => (text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
export const complete = event => !!(event.photo && event.date && event.note.trim())
export const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999')

// What the film reads. `photoAt(event)` says where the picture of an event is.
export function toStory(base, draft, photoAt) {
  return {
    ...base,
    // Empty: not shown. Missing, in an older draft: the film's own.
    ...Object.fromEntries(['question', 'producer', 'welcome'].map(id => [id, draft[id]?.trim() ?? base[id]])),
    events: draft.events.filter(complete).sort(byDate).map(event => ({ date: event.date, photo: photoAt(event), note: event.note.trim() })),
    closingLine: draft.closingLine.trim(),
    leftCard: lines(draft.leftCard).slice(0, MOST_LINES),
    rightCard: lines(draft.rightCard).slice(0, MOST_LINES),
  }
}

// The film opened from the studio: the same story file, with the draft laid over it.
export async function previewStory(base, folder) {
  const draft = await readDraft()
  if (!draft) return null
  const urls = new Map()
  for (const { photo } of draft.events) {
    if (!photo) continue
    const blob = photo.sample ? null : await readPhoto(photo.id)
    if (photo.sample) urls.set(photo.id, folder + photo.sample)
    else if (blob) urls.set(photo.id, URL.createObjectURL(blob))
  }
  draft.events = draft.events.filter(event => urls.has(event.photo?.id))
  return toStory(base, draft, event => urls.get(event.photo.id))
}
