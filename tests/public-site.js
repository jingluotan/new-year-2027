// node tests/public-site.js after npm run build. No root fallback or rewrite rules.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright-core'

const home = '/new-year-2027/', gift = '/another/folder/'
const files = new Map(), served = new Set(), errors = []
for (const file of readdirSync('dist', { recursive: true })) {
  if (statSync('dist/' + file).isFile()) files.set(home + file.replaceAll('\\', '/'), readFileSync('dist/' + file))
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  const name = path.endsWith('/') ? path + 'index.html' : path
  if (!files.has(name)) {
    errors.push(name)
    return res.writeHead(404).end()
  }
  served.add(name)
  res.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(files.get(name))
})
await new Promise(ready => server.listen(0, '127.0.0.1', ready))
const host = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
  const page = await browser.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(host + '/')) errors.push(r.url()) })
  async function play(base) {
    await page.goto(host + base + '?review=1&fixed=1')
    await page.waitForSelector('body.ready')
    await page.evaluate(() => {
      film.skip(film.STANDS + .2)
      document.querySelector('#begin').click()
      film.skip(24 + film.TURN + film.HOLD)
      document.querySelector('#hand').click()
    })
    await page.waitForFunction(() => document.querySelector('#hint').textContent.includes('竖起食指'))
    await page.evaluate(() => {
      document.querySelector('#hand').click()
      document.querySelector('#arrow').click()
      film.skip(25)
    })
    await page.waitForFunction(() => film.onStage)
    for (const file of ['story.json', 'models/horse.glb', 'models/sheep.glb', 'models/castle.glb', 'fonts/numerals.woff2',
      'fonts/cormorant.woff2', 'vision/hand_landmarker.task', 'music/amberlight.mp3', 'music/soar.mp3']) {
      assert.ok(served.has(base + file), base + file)
    }
    assert.ok([...served].some(path => path.startsWith(base) && path.endsWith('.wasm')))
    assert.deepEqual(errors, [])
    console.log(base, 'loaded fonts, music, models, hand tracking and the finale')
  }
  await play(home)
  const cover = await page.evaluate(async () => {
    const image = new Image()
    image.src = 'cover.jpg'
    await image.decode()
    return [image.width, image.height]
  })
  assert.deepEqual(cover, [1200, 630])
  await page.goto(host + home + 'studio.html')
  await page.waitForSelector('body.ready')
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }),
    page.click('#export').then(() => page.click('#ask [value=yes]'))])
  const zip = unzipSync(readFileSync(await download.path()))
  for (const name of ['index.html', 'NOTICE', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'cover.jpg', 'fonts/words.css']) assert.ok(zip[name], name)
  assert.ok(!zip['studio.html'])
  for (const [name, data] of Object.entries(zip)) files.set(gift + name, data)
  console.log('Studio ZIP contains', Object.keys(zip).length, 'files')
  await play(gift)
  assert.ok(served.has(gift + 'fonts/words.css'))
} finally {
  if (errors.length) console.error(errors)
  await browser?.close()
  server.close()
}
