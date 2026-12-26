// node tests/studio.js    the studio in a real browser: add photos, reload, preview, export, and play the unpacked
//                         website from a subfolder. Pictures go to design/web-round-4. Needs a build first.
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, normalize } from 'node:path'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const folder = process.argv.find(a => a.startsWith('--out='))?.slice(6) ?? 'design/web-round-4'
const problems = [], say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) problems.push(what) }
const work = await mkdtemp(join(tmpdir(), 'studio-check-'))
await mkdir(folder, { recursive: true })
const server = await preview({ preview: { port: 4340 }, logLevel: 'error' }), home = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'zh-CN' })
const outside = new Set(), sent = []
context.on('request', request => { if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== 'localhost') outside.add(request.url()); if (request.method() !== 'GET') sent.push(request.url()) })
const watch = page => { page.on('pageerror', error => problems.push(String(error))); return page }

// ---- photos like the ones people have: a sideways phone JPG with EXIF, a large PNG with holes, a WebP
const page = watch(await context.newPage())
await page.goto(home + 'studio.html')
await page.waitForSelector('body.ready')
const paint = (width, height, type, hue, clear) => page.evaluate(async ([width, height, type, hue, clear]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), c = canvas.getContext('2d')
  if (!clear) { const sky = c.createLinearGradient(0, 0, width, 0); sky.addColorStop(0, `hsl(${hue} 45% 72%)`); sky.addColorStop(1, `hsl(${hue + 40} 40% 38%)`); c.fillStyle = sky; c.fillRect(0, 0, width, height) }
  c.fillStyle = '#d33'; c.fillRect(0, 0, width / 6, height / 6)                    // marks the corner that was stored first
  c.fillStyle = `hsl(${hue + 180} 40% 60%)`; c.beginPath(); c.arc(width * .6, height * .5, height * .22, 0, 7); c.fill()
  return canvas.toDataURL(type, .9).split(',')[1]
}, [width, height, type, hue, clear])
const sideways = Buffer.from(await paint(3000, 2000, 'image/jpeg', 200), 'base64')
const exif = Buffer.alloc(100)
exif.write('Exif\0\0MM\0*', 0, 'latin1'); exif.writeUInt32BE(8, 10)
exif.writeUInt16BE(2, 14)                                                        // two entries: orientation, details
exif.writeUInt16BE(0x0112, 16); exif.writeUInt16BE(3, 18); exif.writeUInt32BE(1, 20); exif.writeUInt16BE(6, 24)
exif.writeUInt16BE(0x8769, 28); exif.writeUInt16BE(4, 30); exif.writeUInt32BE(1, 32); exif.writeUInt32BE(40, 36)
exif.writeUInt16BE(1, 46); exif.writeUInt16BE(0x9003, 48); exif.writeUInt16BE(2, 50); exif.writeUInt32BE(20, 52); exif.writeUInt32BE(60, 56)
exif.write('2026:05:17 09:30:00\0', 66, 'latin1')
const head = Buffer.alloc(4); head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(exif.length + 2, 2)
const files = {
  'phone.jpg': Buffer.concat([sideways.subarray(0, 2), head, exif, sideways.subarray(2)]),
  'large.png': Buffer.from(await paint(2600, 1500, 'image/png', 30, true), 'base64'),
  'walk.webp': Buffer.from(await paint(1200, 900, 'image/webp', 120), 'base64'),
  'iphone.heic': Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'latin1'),
}
for (const [name, bytes] of Object.entries(files)) await writeFile(join(work, name), bytes)
const shot = (name, target = page) => target.screenshot({ path: `${folder}/${name}-1440.jpg`, type: 'jpeg', quality: 85 })
const state = () => page.evaluate(() => [...document.querySelectorAll('#events li')].map(row => ({ date: row.querySelector('[type=date]').value, note: row.querySelector('.note').value, sample: row.classList.contains('sample'), size: [row.querySelector('img').naturalWidth, row.querySelector('img').naturalHeight], advice: row.querySelector('.advice').textContent })))
const settled = () => page.waitForFunction(() => !document.getElementById('add').disabled && [...document.querySelectorAll('#events img')].every(image => image.complete && image.naturalWidth))

await settled()
say('it opens with the six samples', (await state()).length === 6)
await page.waitForTimeout(700)
await shot('20-studio-first-visit')

// ---- add, by choosing and by dropping
await page.setInputFiles('#files', [join(work, 'phone.jpg'), join(work, 'walk.webp')])
await page.waitForFunction(() => document.querySelectorAll('#events li').length === 2); await settled()
const transfer = await page.evaluateHandle(bytes => { const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], 'large.png', { type: 'image/png', lastModified: new Date(2026, 8, 3).getTime() })); return data }, files['large.png'].toString('base64'))
await page.dispatchEvent('#letter', 'dragenter', { dataTransfer: transfer }); await page.dispatchEvent('#letter', 'drop', { dataTransfer: transfer })
await page.waitForFunction(() => document.querySelectorAll('#events li').length === 3); await settled()
let now = await state()
say('own photos replace the samples', now.every(event => !event.sample))
const phone = now.find(event => event.date === '2026-05-17')
say('the phone photo stands upright, 2000 px high, with the day it was taken', phone?.size.join() === '1333,2000')
say('large pictures are scaled down', now.some(event => event.size.join() === '2000,1154'))
await page.setInputFiles('#files', join(work, 'iphone.heic'))
await page.waitForFunction(() => /HEIC/.test(document.getElementById('trouble').textContent))
say('a HEIC file is explained, not added', (await state()).length === 3)

const row = date => page.locator('#events li').nth(now.findIndex(event => event.date === date))
await row('2026-05-17').locator('.note').fill('第一次一起看日出')
await row('2026-09-03').locator('.note').fill('把阳台那盆花终于养活了还开了三朵')
say('a long note gets a hint', /有点长/.test((await state())[now.findIndex(event => event.date === '2026-09-03')].advice))
await row('2026-09-03').locator('.note').fill('阳台那盆花终于开了')
const walk = now.findIndex(event => !['2026-05-17', '2026-09-03'].includes(event.date))
await page.locator('#events li').nth(walk).locator('.note').fill('冬天沿着河走了很久')
await page.locator('#events li').nth(walk).locator('[type=date]').fill('2026-01-11')
await page.locator('h1').click()
now = await state()
say('events are in the order of their dates', now.map(event => event.date).join() === '2026-01-11,2026-05-17,2026-09-03')
say('the first line, the name in the credit and the last line can be changed', await page.inputValue('#question') === '准备好新的一年了吗？' && await page.inputValue('#producer') === 'jingluoyun' && await page.inputValue('#welcome') === '欢迎来到' && await page.locator('#opening-page input').count() === 2)
await page.fill('#question', '翻开崭新的篇章吧')
await page.fill('#welcome', '牵着手走进')
await page.fill('#producer', '翟曦 & Zoë')
await page.fill('#closingLine', '明年也一起慢慢走')
await page.fill('#leftCard', '这一年谢谢你，\n陪我走了好远。')
await page.fill('#rightCard', '明年也别走散，\n我们慢慢来，\n新年快乐呀。')
say('different line counts get a gentle hint', /左边 2 行，右边 3 行/.test(await page.textContent('#balance')))
await page.fill('#leftCard', '这一年谢谢你，\n陪我走了好远，\n每一步都记得。')
say('and it goes when they match', await page.isHidden('#balance'))

// ---- reload
await page.reload(); await page.waitForSelector('body.ready'); await settled()
const after = await state()
say('everything is still there after a reload', JSON.stringify(after) === JSON.stringify(now) && await page.inputValue('#closingLine') === '明年也一起慢慢走' && await page.inputValue('#producer') === '翟曦 & Zoë' && await page.inputValue('#question') === '翻开崭新的篇章吧' && await page.inputValue('#welcome') === '牵着手走进' && (await page.inputValue('#rightCard')).split('\n').length === 3)
await page.evaluate(() => document.querySelector('#moments').scrollIntoView()); await page.waitForTimeout(800)
await shot('21-studio-own-photos')
await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await shot('19-studio-title')
await page.locator('#letter').scrollIntoViewIfNeeded(); await page.evaluate(() => document.querySelector('#letter').scrollIntoView()); await page.waitForTimeout(300)
await shot('22-studio-letter')

// ---- a draft from before there was a credit still opens
await page.evaluate(() => new Promise(done => { const request = indexedDB.open('new-year-2027', 1); request.onsuccess = () => { const task = request.result.transaction('draft', 'readwrite'), store = task.objectStore('draft'), get = store.get('story'); get.onsuccess = () => { const draft = get.result; for (const id of ['question', 'producer', 'welcome']) delete draft[id]; draft.title = '又一年'; draft.titleLine = ''; store.put(draft, 'story') }; task.oncomplete = () => { request.result.close(); done() } } }))
await page.reload(); await page.waitForSelector('body.ready'); await settled()
say('an old draft with a title still opens, with the lines and the credit of the film', (await state()).length === 3 && await page.inputValue('#producer') === 'jingluoyun' && await page.inputValue('#question') === '准备好新的一年了吗？' && await page.inputValue('#welcome') === '欢迎来到')
await page.fill('#question', '翻开崭新的篇章吧')
await page.fill('#welcome', '牵着手走进')
await page.fill('#producer', '翟曦 & Zoë')

// ---- the film with this content, played through
async function play(film, name) {
  await film.waitForFunction(() => window.film && document.body.classList.contains('ready'), null, { timeout: 30000 })
  const skip = seconds => film.evaluate(s => window.film.skip(s), seconds)
  await skip(8)
  say(name + ': the question and the credit are the own ones', await film.evaluate(() => window.film.credit) === '翟曦 & Zoë 出品' && await film.evaluate(() => window.film.question) === '翻开崭新的篇章吧')
  await film.evaluate(() => window.film.draw()); await film.screenshot({ path: `${folder}/27-credit-${name.split(' ')[0]}-1440.jpg`, type: 'jpeg', quality: 90 })
  await film.mouse.click(500, 800); await skip(40)
  say(name + ': the tab has the years', await film.title() === '2026 → 2027')
  const notes = await film.locator('.memory span').allTextContents()
  say(name + ': it shows the three own events', ['冬天沿着河走了很久', '第一次一起看日出', '阳台那盆花终于开了'].every((note, i) => notes[i]?.includes(note)))
  const at = await film.evaluate(() => { const s = window.film.events[1]; return [s.x, s.y] })
  await film.mouse.click(...at)
  await film.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
  const box = await film.evaluate(() => { const i = document.querySelector('#viewer img').getBoundingClientRect(); return [i.width / i.height, i.top, innerHeight - i.bottom] })
  say(name + ': the portrait photo opens whole and upright', Math.abs(box[0] - 1333 / 2000) < .02 && box[1] > 0 && box[2] > 80)
  if (name === 'preview') { await film.waitForTimeout(900); await shot('23-film-portrait-photo', film) }
  await film.keyboard.press('Escape'); await film.waitForFunction(() => document.getElementById('viewer').hidden); await skip(4)
  if (name !== 'preview') { await film.waitForTimeout(1200); await shot('26-exported-website', film) }
  await film.evaluate(() => { document.addEventListener('act3', () => { window.arrived = true }); document.getElementById('arrow').click() })
  for (let i = 0; i < 25; i++) await skip(1)
  say(name + ': it plays through to act 3', await film.evaluate(() => window.arrived === true))
}
const popup = async button => { const [film] = await Promise.all([context.waitForEvent('page'), page.click(button)]); await film.waitForLoadState(); return watch(film) }
const film = await popup('#preview')
await film.goto(film.url() + '&review=1&fixed=1')
await play(film, 'preview')
await film.close()
const cards = await popup('#ending')
await cards.waitForFunction(() => document.body.dataset.act === '3' && document.body.classList.contains('ready'))
say('the second button goes straight to the card words', (await cards.textContent('#ending')).includes('明年也一起慢慢走') && (await cards.textContent('#ending')).includes('牵着手走进 2027'))
await cards.waitForTimeout(6000)
await shot('25-card-words', cards)
await cards.close()

// ---- export, unpack into a subfolder of a plain web server, play
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#export')])
const packed = unzipSync(new Uint8Array(await readFile(await download.path()))), names = Object.keys(packed)
const story = JSON.parse(Buffer.from(packed['story.json']).toString())
console.log('ZIP:', names.length, 'files,', (Object.values(packed).reduce((sum, file) => sum + file.length, 0) / 1e6).toFixed(1), 'MB unpacked')
say('the ZIP holds the film, the story and three photos, but no studio', names.includes('index.html') && !names.some(name => /studio|film-files/.test(name)) && names.filter(name => name.startsWith('photos/')).length === 3)
say('story.json has the three lines and nothing of the old title pages', story.producer === '翟曦 & Zoë' && story.question === '翻开崭新的篇章吧' && story.welcome === '牵着手走进' && !['title', 'titleLine', 'titleOpen'].some(key => key in story) && !('opening' in story.texts))
say('story.json has the card fields', story.closingLine === '明年也一起慢慢走' && story.leftCard.length === 3 && story.rightCard.length === 3 && story.events.length === 3)
const sheet = Buffer.from(packed[story.fonts] ?? '').toString(), has = [...sheet.matchAll(/Noto Serif SC';font-weight:(\d+)[^}]*?unicode-range:([^}]*)/g)].map(([, weight, range]) => [weight, new Set(range.split(',').map(point => parseInt(point.slice(2), 16)))])
const written = [...new Set(JSON.stringify([story.events, story.closingLine, story.leftCard, story.rightCard, story.ending, story.texts, story.producer, story.question, story.welcome]) + '出品年月日0123456789')].filter(letter => letter > ' ')
say(`the small font (${(sheet.length / 1000).toFixed(0)} kB) holds every character in both weights, and the title in a third`, [['300', written], ['400', written], ['600', [...story.question]]].every(([weight, letters]) => letters.every(letter => has.some(([own, points]) => own === weight && points.has(letter.codePointAt(0))))))
say('and the complete font stays out', !names.some(name => /noto-serif-sc-/.test(name)))
const site = join(work, 'site', 'some', 'where')
for (const [name, bytes] of Object.entries(packed)) { await mkdir(dirname(join(site, name)), { recursive: true }); await writeFile(join(site, name), bytes) }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }
const missing = [], plain = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname))
  try { const body = await readFile(join(work, 'site', path.endsWith('\\') || path.endsWith('/') ? path + 'index.html' : path)); response.writeHead(200, { 'content-type': types[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body) }
  catch { missing.push(path); response.writeHead(404).end() }
}).listen(0)
const stranger = await browser.newContext({ viewport: { width: 1440, height: 900 } }), finished = watch(await stranger.newPage())
await finished.goto(`http://localhost:${plain.address().port}/some/where/?review=1&fixed=1`)
await play(finished, 'exported website')
say('nothing it needs is missing', missing.length === 0)
if (missing.length) console.log(missing)
plain.close()

// ---- reset
await page.click('#reset'); await shot('24-studio-reset')
await page.click('#ask [value=no]')
say('reset asks first', (await state()).length === 3)
await page.click('#reset'); await page.click('#ask [value=yes]')
await page.waitForFunction(() => document.querySelectorAll('#events li.sample').length === 6)
say('and then brings the samples back', true)
say('nothing was sent anywhere', outside.size === 0 && sent.length === 0)

await browser.close()
await server.close()
await rm(work, { recursive: true, force: true })
if (problems.length) { console.log([...new Set(problems)].join('\n').slice(0, 3000)); process.exitCode = 1 }
