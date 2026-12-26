// The window changes while act 3 is still being prepared behind act 1, and again later: act 3 must always fit the canvas.
// Measured on the screen: a circle in its scene has to be round, and the picture has to be the one of a page that had this size from the start.
// node tests/resize.js [folder for the pictures]
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const out = process.argv[2] ?? '.local/resize', AT = 21
await mkdir(out, { recursive: true })
const server = await createServer({ server: { port: 4341, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls.local[0], browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) process.exitCode = 1 }
const HIDE = '#cursor,#hint,nav,#credit,#ending{display:none!important}#film{transition:none!important}'

async function newPage(width, height) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', error => say(`no error: ${String(error).slice(0, 300)}`, false))
  // The film's clock stops when the test says so; the act is then drawn at one exact second.
  await page.addInitScript(() => {
    const next = requestAnimationFrame.bind(window)
    window.requestAnimationFrame = work => { const go = now => window.frozen && /act\.draw|thin/.test(work) ? next(go) : work(now); return next(go) }
  })
  return page
}
// Opens the whole film and changes the window by `sizes` while act 3 is being prepared: first while its castle is still on the way, and the last time when all is made
// and only the shaders wait for a quiet moment (the words of the opening are held back for this). Then on to act 3.
async function film(start, sizes) {
  const page = await newPage(...start)
  let release, asked
  const held = new Promise(done => { release = done }), waiting = new Promise(done => { asked = done })
  await page.route('**/castle.glb', async route => { asked(); await held; await route.continue() })
  await page.goto(url + '?review=1&fixed=1')
  await page.waitForFunction(() => window.film?.dawn?.clock > .5, null, { timeout: 30000 })
  await page.evaluate(() => { window.frozen = true })
  await waiting
  for (const [width, height] of sizes.slice(0, -1)) { await page.setViewportSize({ width, height }); await page.waitForTimeout(120) }
  release()
  await page.waitForFunction(() => window.film.resting, null, { timeout: 30000, polling: 50 })
  await page.setViewportSize({ width: sizes.at(-1)[0], height: sizes.at(-1)[1] })
  await page.waitForTimeout(150)
  say(`${start} changed ${sizes.length} times while act 3 was not ready`, await page.evaluate(() => window.film.act === null))
  await page.evaluate(() => { window.film.skip(5); window.frozen = false })
  await page.waitForFunction(() => window.film.act, null, { timeout: 30000 })
  await page.evaluate(() => { const f = window.film; document.getElementById('begin').click(); f.skip(30 + f.TURN + f.HOLD); f.passage.start(); f.skip(9.35 + 14.4) })
  await page.waitForFunction(() => window.film.onStage, null, { timeout: 30000 })
  await page.evaluate(() => { window.act3 = window.film.act })
  return page
}
async function alone(width, height) {
  const page = await newPage(width, height)
  await page.goto(url + '?act=3&fixed=1')
  await page.waitForFunction(() => window.act3 && document.body.classList.contains('ready'), null, { timeout: 30000 })
  return page
}
async function still(page, at = AT) {
  await page.addStyleTag({ content: HIDE })
  await page.evaluate(at => { document.body.classList.remove('dark'); window.frozen = true; const act = window.act3; if (act.time < at) act.skip(at - act.time); act.draw() }, at)
  await page.waitForTimeout(150)
  await page.evaluate(() => window.act3.draw())
}
const look = async (page, name) => { const shot = await page.screenshot({ type: 'jpeg', quality: 90, ...name && { path: `${out}/${name}.jpg` } }); return shot.toString('base64') }
// A white disc of 3 m where the sheep stands, alone in the dark: its width over its height as the window shows it (the canvas is stretched over the whole window).
const circle = page => page.evaluate(async () => {
  const three = await import('/@id/three'), act = window.act3, film = document.getElementById('film'), disc = new three.Mesh(new three.CircleGeometry(1.5, 96), new three.MeshBasicMaterial({ color: new three.Color(60, 60, 60), depthTest: false }))
  disc.position.set(0, 2, act.sheep.group.position.z); disc.renderOrder = 99; disc.frustumCulled = false
  const others = act.scene.children.map(object => [object, object.visible])
  for (const [object] of others) object.visible = false
  act.scene.add(disc); act.draw()
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'); canvas.width = film.width; canvas.height = film.height; pen.drawImage(film, 0, 0)
  act.scene.remove(disc)
  for (const [object, visible] of others) object.visible = visible
  act.draw()
  const pixels = pen.getImageData(0, 0, canvas.width, canvas.height).data, columns = new Array(canvas.width).fill(0), rows = new Array(canvas.height).fill(0)
  for (let i = 0, k = 0; k < pixels.length; i++, k += 4) if (Math.min(pixels[k], pixels[k + 1], pixels[k + 2]) > 250) { columns[i % canvas.width]++; rows[Math.floor(i / canvas.width)]++ }
  const box = film.getBoundingClientRect()
  return Math.max(...rows) * box.width / film.width / (Math.max(...columns) * box.height / film.height)
})
const differ = (page, a, b) => page.evaluate(async list => {
  const [x, y] = await Promise.all(list.map(async data => { const image = new Image(); image.src = 'data:image/jpeg;base64,' + data; await image.decode(); const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'); canvas.width = 160; canvas.height = 90; pen.drawImage(image, 0, 0, 160, 90); return pen.getImageData(0, 0, 160, 90).data }))
  let sum = 0; for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i])
  return sum / x.length / .75
}, [a, b])
async function fits(page, what, share = 1) {
  const s = await page.evaluate(() => { const canvas = document.getElementById('film'); return { ...window.act3.size, canvas: [canvas.width, canvas.height], window: innerWidth / innerHeight, ratio: devicePixelRatio, wide: innerWidth, kind: window.act3.stage } }), round = await circle(page)
  say(`${what}: a circle is round (${round.toFixed(3)})`, Math.abs(round - 1) < .03)
  say(`${what}: window ${s.window.toFixed(2)}, act 3 ${s.aspect.toFixed(2)}, canvas ${s.canvas}, film ${s.width}x${s.film}, mirror ${s.mirror}, words for a ${s.words.kind} screen`,
    Math.abs(s.aspect - s.window) < .01 && Math.abs(s.film - s.canvas[1] * share) <= 1 && Math.abs(s.width - s.canvas[0] * share) <= 1 && Math.abs(s.mirror[0] / s.mirror[1] - s.window) < .02 && s.words.kind === s.kind && s.kind === (s.window < .8 ? 'upright' : 'wide'))
  return s
}

try {
  // Half a window, maximised in the first seconds: what the visitor had.
  let page = await film([1280, 1261], [[2560, 1261]])
  await still(page)
  await fits(page, 'half a window, then maximised')
  let same = await alone(2560, 1261)
  await still(same)
  let gap = await differ(page, await look(page, 'act3-2560x1261-after-early-resize'), await look(same, 'act3-2560x1261-right-from-the-start'))
  say(`the picture is the one of a window that never changed (difference ${gap.toFixed(2)} of 255)`, gap < 1.5)
  await same.close(); await page.close()

  // Small, upright, wide again.
  page = await film([900, 500], [[500, 900], [1600, 788]])
  await still(page)
  const words = (await fits(page, 'small, upright, then wide')).words
  say(`the words are made for the pixels of the large window (${words.pixels.toFixed(2)} for each unit)`, words.pixels > .5)
  same = await alone(1600, 788)
  await still(page, 46); await still(same, 46)
  gap = await differ(page, await look(page, 'words-1600x788-after-three-sizes'), await look(same))
  say(`the words too are those of a window that never changed (difference ${gap.toFixed(2)})`, gap < 3)
  await same.close()

  // Later changes, in the act itself. Another monitor: the same size, twice the pixels, and no `resize`.
  const cdp = await page.context().newCDPSession(page), before = await page.evaluate(() => document.getElementById('film').width)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 788, deviceScaleFactor: 1.5, mobile: false })
  await page.evaluate(() => { window.frozen = false })                   // it is seen with the next frame
  await page.waitForTimeout(200)
  await page.evaluate(() => { window.frozen = true })
  const dense = await fits(page, 'another devicePixelRatio')
  say(`it is drawn with the pixels of the new screen (${before} to ${dense.canvas[0]})`, dense.canvas[0] > before * 1.3)
  await page.evaluate(() => { window.act3.thin(.4); window.act3.draw() })
  await fits(page, 'a smaller film on a weak device', .6)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 500, height: 900, deviceScaleFactor: 1, mobile: false })
  await page.waitForFunction(() => window.act3.size.words.kind === 'upright', null, { timeout: 15000 })
  await fits(page, 'turned upright, still the smaller film', .6)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 640, deviceScaleFactor: 1, mobile: false })
  await page.waitForFunction(() => window.act3.size.words.kind === 'wide', null, { timeout: 15000 })
  await fits(page, 'and wide again', .6)
  await page.close()

  // Ready for a wide window, turned upright before the act begins; then full screen by its own button.
  page = await film([1600, 788], [[1000, 700], [500, 900]])
  await still(page)
  await fits(page, 'wide, then upright')
  await page.close()
  // Chrome without a window has no screen to fill, so the size it would get is set by hand.
  page = await alone(1280, 640)
  await page.evaluate(() => document.getElementById('screen').click()).catch(() => {})
  await page.setViewportSize({ width: 1920, height: 1080 })
  await still(page)
  await fits(page, 'from a window to full screen, while the act plays')
  await page.close()
} finally {
  await browser.close()
  await server.close()
}
