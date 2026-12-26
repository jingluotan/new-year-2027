// node tests/weight.js    what a visitor of the exported website downloads: before the opening can be clicked, after it,
//                         and in total, over a slow line. Needs a build first. --mbit=4 sets the line, --hand adds the camera.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { gzipSync, unzipSync } from 'fflate'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const mbit = +(process.argv.find(a => a.startsWith('--mbit='))?.slice(7) ?? 4), hand = process.argv.includes('--hand')
const server = await preview({ preview: { port: 4360 }, logLevel: 'error' }), home = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })   // no other server can be reached, so nothing may need one

// The real export, unpacked on a plain web server. Most hosts compress text and nothing else.
const studio = await browser.newPage()
await studio.goto(home + 'studio.html'); await studio.waitForSelector('body.ready'); await studio.waitForFunction(() => !document.getElementById('export').disabled)
const [download] = await Promise.all([studio.waitForEvent('download', { timeout: 60000 }), studio.click('#export').then(() => studio.click('#ask [value=yes]'))])
const zip = await readFile(await download.path()), site = unzipSync(new Uint8Array(zip))
await studio.close(); await server.close()
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }
const served = new Map(), plain = createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace('/film/', '') || 'index.html', body = site[name], type = types[extname(name)]
  if (!body) return response.writeHead(404).end()
  const text = /html|javascript|css|json/.test(type ?? ''), sent = text ? gzipSync(body) : body, headers = { 'content-type': type ?? 'application/octet-stream', 'accept-ranges': 'bytes' }
  served.set(name, sent.length)
  if (text) headers['content-encoding'] = 'gzip'
  const range = !text && /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? '')
  if (!range) return response.writeHead(200, { ...headers, 'content-length': sent.length }).end(sent)
  const from = +range[1], to = range[2] ? +range[2] : sent.length - 1
  response.writeHead(206, { ...headers, 'content-range': `bytes ${from}-${to}/${sent.length}`, 'content-length': to - from + 1 }).end(sent.subarray(from, to + 1))
}).listen(0)

const context = await browser.newContext({ viewport: { width: 1440, height: 810 } }), page = await context.newPage(), line = await context.newCDPSession(page)
const files = new Map(), names = new Map(), foreign = []
let phase = 'before'
await line.send('Network.enable')
await line.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: mbit * 125000, uploadThroughput: 125000 })
line.on('Network.requestWillBeSent', ({ requestId, request }) => {
  if (!/^http/.test(request.url)) return
  if (!request.url.startsWith(`http://localhost:${plain.address().port}/`)) foreign.push(request.url)
  names.set(requestId, request.url.split('/film/')[1] || 'index.html')
})
line.on('Network.dataReceived', ({ requestId, encodedDataLength }) => {
  const name = names.get(requestId)
  if (!name) return
  const file = files.get(name) ?? { before: 0, after: 0 }
  file[phase] += encodedDataLength
  files.set(name, file)
})
const start = performance.now(), seconds = () => ((performance.now() - start) / 1000).toFixed(1)
await page.goto(`http://localhost:${plain.address().port}/film/?review=1`, { waitUntil: 'commit' })
await page.waitForFunction(() => window.film && document.body.classList.contains('ready'), null, { timeout: 120000 })
const ready = seconds()
phase = 'after'
await line.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: -1 })
await page.evaluate(() => { film.skip(film.STANDS + .2); document.getElementById('begin').click(); film.skip(24 + film.TURN + film.HOLD) })
await page.waitForTimeout(1500)
await page.evaluate(() => { document.getElementById('arrow').click(); film.skip(25) })
await page.waitForTimeout(3000)
if (hand) { await page.evaluate(() => { document.body.classList.remove('dark'); document.getElementById('hand').click() }); await page.waitForFunction(() => document.getElementById('hint').textContent.includes('竖起食指'), null, { timeout: 30000 })
  // The worker's own requests do not show up on the page's line; it reads its files whole.
  for (const [name, size] of served) if (!files.has(name) && size > 1000) files.set(name + ' (hand tracking)', { before: 0, after: size })
}

const mb = bytes => (bytes / 1e6).toFixed(2).padStart(7), sum = key => [...files.values()].reduce((total, file) => total + file[key], 0)
const groups = {}
for (const [name, file] of files) {
  const group = /noto-serif|serif-\d/.test(name) ? 'Chinese font' : /^photos/.test(name) ? 'photos' : name
  const entry = groups[group] ??= { before: 0, after: 0, count: 0 }
  entry.before += file.before; entry.after += file.after; entry.count++
}
console.log(' before   after  MB')
for (const [name, file] of Object.entries(groups).sort(([, a], [, b]) => b.before + b.after - a.before - a.after)) if (file.before + file.after > 20000) console.log(mb(file.before), mb(file.after), '', name, file.count > 1 ? `(${file.count} files)` : '')
console.log(mb(sum('before')), mb(sum('after')), ' sum; total', mb(sum('before') + sum('after')).trim(), 'MB')
console.log(`the opening can be clicked after ${ready} s at ${mbit} Mbit/s; ZIP ${mb(zip.length).trim()} MB, unpacked ${mb(Object.values(site).reduce((total, file) => total + file.length, 0)).trim()} MB, ${Object.keys(site).length} files`)
console.log('requests to other servers:', foreign.length ? foreign : 'none')
await browser.close(); plain.close()
if (foreign.length || sum('before') > 6e6) process.exitCode = 1
