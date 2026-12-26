import './studio.css'
import words from './studio-labels.json'
import { MOST_LINES, byDate, clearDraft, complete, lines, readDraft, readPhoto, removePhoto, writeDraft, writePhoto } from './draft.js'
import { formatDate } from './story.js'
import { exportFilm } from './studio-export.js'
import { preparePhoto } from './studio-images.js'

const MOST = 10, LONG_NOTE = 12, LONG_LINE = 11, LONG_CLOSING = 14, LONG_NAME = 12, LONG_QUESTION = 14, LONG_WELCOME = 8
const $ = id => document.getElementById(id), folder = import.meta.env.BASE_URL
const fields = ['question', 'producer', 'closingLine', 'leftCard', 'rightCard', 'welcome']
const length = text => [...text.trim()].length
let draft, original, urls = new Map(), busy = false

// ---- content
async function samples() {
  const story = await (await fetch(folder + 'story.json')).json()
  return {
    events: story.events.map((event, i) => ({ id: 'sample-' + i, sample: true, date: event.date, note: event.note, photo: { id: 'sample-' + i, sample: event.photo } })),
    question: story.question, producer: story.producer, welcome: story.welcome, closingLine: story.closingLine, leftCard: story.leftCard.join('\n'), rightCard: story.rightCard.join('\n'),
  }
}
let writing = 0
async function save() {
  const mine = ++writing
  try {
    // Written on every keystroke. The browser keeps the order, so a preview opened right after sees it all.
    await writeDraft(draft)
    if (mine === writing) say('已保存在这个浏览器里')
  } catch { say('浏览器不让保存，关掉页面内容会丢失', true) }
}
function say(text, bad = false) { $('saved').textContent = text; $('saved').classList.toggle('bad', bad) }
function trouble(text) { $('trouble').textContent = text; $('trouble').hidden = !text }

async function urlOf(photo) {
  if (photo.sample) return folder + photo.sample
  if (!urls.has(photo.id)) {
    const blob = await readPhoto(photo.id)
    if (!blob) return ''
    urls.set(photo.id, URL.createObjectURL(blob))
  }
  return urls.get(photo.id)
}
function forget(photo) {
  if (!photo || photo.sample) return
  URL.revokeObjectURL(urls.get(photo.id))
  urls.delete(photo.id)
  removePhoto(photo.id).catch(() => {})
}

// ---- events
const rows = new Map()
function build(event) {
  const row = document.createElement('li')
  row.innerHTML = `
    <button type="button" class="photo"><img alt=""><span>换一张</span></button>
    <div class="fields">
      <label class="when"><input type="date" min="2000-01-01" max="2099-12-31"><span class="day" aria-hidden="true"></span></label>
      <input class="note" maxlength="18" autocomplete="off" spellcheck="false">
      <p class="advice"></p>
    </div>
    <button type="button" class="remove plain"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>`
  const date = row.querySelector('[type=date]'), note = row.querySelector('.note')
  date.setAttribute('aria-label', words.events.date.label)
  note.setAttribute('aria-label', words.events.note.label)
  note.placeholder = words.events.note.label + '，写件具体的小事'
  const own = () => { delete event.sample; refresh(); save() }
  note.oninput = () => { event.note = note.value; own() }
  date.oninput = () => { event.date = date.value; own() }
  // Only move the row when the date is finished, not while a year is being typed.
  date.onblur = () => arrange()
  row.querySelector('.photo').onclick = () => choose(event)
  row.querySelector('.remove').onclick = () => {
    draft.events = draft.events.filter(other => other !== event)
    forget(event.photo)
    arrange(); save()
  }
  row.event = event
  return row
}
function arrange() {
  draft.events.sort(byDate)
  for (const [id, row] of rows) if (!draft.events.some(event => event.id === id)) { row.remove(); rows.delete(id) }
  const list = $('events'), active = document.activeElement
  draft.events.forEach((event, i) => {
    let row = rows.get(event.id)
    if (!row) rows.set(event.id, row = build(event))
    if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null)
  })
  if (active?.isConnected && active !== document.activeElement) active.focus()
  refresh()
}
function refresh() {
  for (const event of draft.events) {
    const row = rows.get(event.id), date = row.querySelector('[type=date]'), note = row.querySelector('.note'), image = row.querySelector('img')
    if (date !== document.activeElement) date.value = event.date
    row.querySelector('.day').textContent = event.date ? formatDate(event.date) : '填上日期'
    if (note !== document.activeElement) note.value = event.note
    if (event.photo && image.dataset.photo !== event.photo.id) {
      image.dataset.photo = event.photo.id
      urlOf(event.photo).then(url => { image.src = url })
    }
    row.classList.toggle('sample', !!event.sample)
    row.querySelector('.photo').setAttribute('aria-label', '换照片：' + (event.note || event.date))
    row.querySelector('.remove').setAttribute('aria-label', '删掉这个片段：' + (event.note || event.date))
    const count = length(event.note)
    row.querySelector('.advice').textContent = !event.date ? '填上日期，它才会出现在影片里'
      : !count ? '写上一句话，它才会出现在影片里'
      : count > LONG_NOTE ? `${count} 个字有点长，10 个字左右最好看` : ''
  }
  const count = draft.events.length
  $('samples').hidden = !draft.events.some(event => event.sample)
  $('add').disabled = busy || count >= MOST && !draft.events.some(event => event.sample)
  $('add').querySelector('small').textContent = count >= MOST ? '已经有 10 个片段了，删掉一个才能再加' : '点这里选，或者直接拖进来，一次可以放好几张'
  const ready = draft.events.some(complete)
  for (const id of ['preview', 'export']) $(id).disabled = busy || !ready
  $('ending').disabled = busy
  advise()
}

let target = null
function choose(event) { target = event; $('files').multiple = !event; $('files').click() }
async function take(files, event) {
  files = [...files]
  if (!files.length || busy) return
  busy = true
  trouble('')
  say('正在整理照片…')
  refresh()
  const problems = new Set()
  let added = false
  for (const file of event ? files.slice(0, 1) : files) {
    const own = draft.events.filter(other => !other.sample).length
    if (!event && own >= MOST) { problems.add('最多放 10 个片段，多出来的照片没有加进来。'); break }
    try {
      const { blob, date } = await preparePhoto(file), photo = { id: crypto.randomUUID() }
      try { await writePhoto(photo.id, blob) }
      catch { problems.add('浏览器的存储空间不够，照片没有存进去。'); break }
      if (event) {
        const before = event.photo
        event.photo = photo
        delete event.sample
        forget(before)
      } else draft.events.push({ id: photo.id, date, note: '', photo })
      added = true
    } catch (error) {
      problems.add(error.message === 'heic' ? `“${file.name}” 是 HEIC 格式，这个浏览器打不开。先在手机或电脑上转成 JPG 再放。` : `“${file.name}” 打不开，换成 JPG、PNG 或 WebP 试试。`)
    }
  }
  if (added && !event) {
    draft.events = draft.events.filter(other => !other.sample)
    navigator.storage?.persist?.().catch(() => {})
  }
  busy = false
  arrange()
  await save()
  trouble([...problems].join('\n'))
}
$('add').onclick = () => choose(null)
$('files').onchange = () => { const files = [...$('files').files]; $('files').value = ''; take(files, target) }

let depth = 0
const carries = event => event.dataTransfer?.types.includes('Files')
addEventListener('dragenter', event => { if (carries(event)) { depth++; document.body.classList.add('dropping') } })
addEventListener('dragleave', event => { if (carries(event) && --depth <= 0) { depth = 0; document.body.classList.remove('dropping') } })
addEventListener('dragover', event => {
  if (!carries(event)) return
  event.preventDefault()
  document.querySelector('.aimed')?.classList.remove('aimed')
  event.target.closest?.('.photo')?.classList.add('aimed')
})
addEventListener('drop', event => {
  if (!carries(event)) return
  event.preventDefault()
  depth = 0
  document.body.classList.remove('dropping')
  document.querySelector('.aimed')?.classList.remove('aimed')
  // On a photo: replace that one. Anywhere else: new moments.
  take(event.dataTransfer.files, event.target.closest?.('.photo')?.closest('li').event ?? null)
})

// ---- words
function advise() {
  const left = lines(draft.leftCard), right = lines(draft.rightCard)
  const about = (id, rows) => {
    const long = rows.find(row => length(row) > LONG_LINE)
    const text = rows.length > MOST_LINES ? `最多 ${MOST_LINES} 行，后面的不会出现在影片里`
      : long ? `“${[...long].slice(0, 5).join('')}…” 这行有点长，拆成两行更好看` : ''
    $(id + '-help').textContent = text || words[id].help
    $(id + '-help').classList.toggle('advice', !!text)
  }
  about('leftCard', left)
  about('rightCard', right)
  const short = (id, most, good) => {
    const count = length(draft[id]), long = count > most
    $(id + '-help').textContent = long ? `${count} 个字有点长，${good}最好看` : words[id].help
    $(id + '-help').classList.toggle('advice', long)
  }
  short('closingLine', LONG_CLOSING, '10 个字左右')
  short('producer', LONG_NAME, '短一点')
  short('question', LONG_QUESTION, '10 个字左右')
  short('welcome', LONG_WELCOME, '4 个字左右')
  const uneven = left.length && right.length && left.length !== right.length
  $('balance').hidden = !uneven
  $('balance').textContent = uneven ? `左边 ${left.length} 行，右边 ${right.length} 行。行数一样会更整齐，不改也可以。` : ''
}
for (const id of fields) {
  document.querySelector(`label[for=${id}]`).textContent = words[id].label
  $(id).oninput = () => { draft[id] = $(id).value; advise(); save() }
}

// ---- actions
function ask(title, text, yes) {
  const box = $('ask')
  box.querySelector('h2').textContent = title
  box.querySelector('p').textContent = text
  box.querySelector('[value=yes]').textContent = yes
  box.returnValue = 'no'
  box.showModal()
  return new Promise(done => { box.onclose = () => done(box.returnValue === 'yes') })
}
$('preview').onclick = () => open(folder + 'index.html?preview=1', 'film')
$('ending').onclick = () => open(folder + 'index.html?preview=1&act=3', 'film')
$('reset').onclick = async () => {
  if (busy || !await ask('全部清空？', '这里的照片和文字会从浏览器里删掉，找不回来。影片会回到示例内容。', '清空')) return
  await clearDraft()
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
  draft = structuredClone(original)
  show()
  trouble('')
  await save()
  say('已经清空，回到了示例')
}
$('export').onclick = async () => {
  const unfinished = draft.events.filter(event => !complete(event)).length, sample = draft.events.some(event => event.sample)
  const untouched = fields.filter(id => !['question', 'producer', 'welcome'].includes(id)).filter(id => draft[id].trim() && draft[id] === original[id]).map(id => words[id].label)
  const warnings = [sample && '里面还有示例片段。', untouched.length && `“${untouched.join('”“')}”还是示例文字。`, unfinished && `有 ${unfinished} 个片段没写完，不会放进去。`].filter(Boolean)
  if (warnings.length && !await ask('现在就导出？', warnings.join(''), '照样导出')) return
  busy = true
  refresh()
  try {
    const zip = await exportFilm(draft, folder, share => say(`正在打包 ${Math.round(share * 100)}%`)), link = document.createElement('a')
    link.href = URL.createObjectURL(zip)
    link.download = 'new-year-2027.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    say('打包好了。解压后把整个文件夹放到网上就能打开')
  } catch (error) {
    console.error(error)
    say(error.message === 'not built' ? '要导出，请用 studio.bat 打开这个页面' : '没打包成功，再试一次', true)
  }
  busy = false
  refresh()
}

function show() {
  for (const id of fields) $(id).value = draft[id]
  arrange()
}

// A still, quiet version of the film's sky.
function sky() {
  const canvas = $('stars'), scale = Math.min(2, devicePixelRatio), paint = canvas.getContext('2d')
  canvas.width = innerWidth * scale; canvas.height = innerHeight * scale
  let seed = 7
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (let i = 0; i < innerWidth * innerHeight / 5200; i++) {
    const bright = random() ** 6
    paint.fillStyle = `rgba(${random() < .15 ? '255,222,190' : '196,214,255'},${.12 + .6 * bright})`
    paint.beginPath()
    paint.arc(random() * canvas.width, random() * canvas.height, (.45 + 1.1 * bright) * scale, 0, 7)
    paint.fill()
  }
}
addEventListener('resize', sky)
sky()

$('moments-title').textContent = words.events.label
$('moments-help').textContent = words.events.help + words.events.photo.help
const stored = await readDraft().catch(() => { say('浏览器不让保存，关掉页面内容会丢失', true) })
original = await samples()
draft = stored ?? structuredClone(original)
for (const id of fields) draft[id] ??= original[id]      // a draft from before there was such a field
for (const id of ['title', 'titleLine']) delete draft[id]        // and what it still says about the old title page
show()
if (stored) say('接着上次的内容')
document.body.classList.add('ready')
