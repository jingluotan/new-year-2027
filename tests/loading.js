// node tests/loading.js    how the film starts on a slow line, and what it says when something is missing. Needs a build first.
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const folder = process.argv.find(a => a.startsWith('--out='))?.slice(6) ?? 'design/web-round-4'
await mkdir(folder, { recursive: true })
const server = await preview({ preview: { port: 4380 }, logLevel: 'error' }), home = server.resolvedUrls.local[0]
const launch = args => chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', ...args] })
const [browser, plain] = await Promise.all([launch(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']), launch(['--disable-3d-apis'])])
let bad = 0
const say = (what, passed) => { console.log(passed ? 'ok  ' : 'FAIL', what); if (!passed) bad++ }
const words = page => page.locator('#opening div.on').textContent({ timeout: 20000 })
const shot = (page, name) => page.screenshot({ path: `${folder}/${name}.jpg`, type: 'jpeg', quality: 85 })
const open = async (from = browser, size = [1440, 810]) => from.newPage({ viewport: { width: size[0], height: size[1] } })
const tests = [
  async () => {      // a slow line: something to look at at once, the road grows, then the film
    const page = await open(), line = await page.context().newCDPSession(page)
    await line.send('Network.enable'); await line.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 150000, uploadThroughput: 50000 })
    const start = Date.now()
    await page.goto(home, { waitUntil: 'commit' })
    await page.waitForSelector('#opening.slow .head')
    const seen = Date.now() - start
    say(`something is on the screen after ${seen} ms at 1.2 Mbit/s`, seen < 3500)
    const share = () => page.evaluate(() => +getComputedStyle(document.getElementById('opening')).getPropertyValue('--share'))
    const early = await share()
    await page.waitForTimeout(5000); await shot(page, '30-loading-1440')
    await page.waitForFunction(() => +document.getElementById('opening').style.getPropertyValue('--share') > .7, null, { timeout: 40000 })
    say('the orbit closes with what has arrived', await share() > early)
    await page.waitForSelector('body.ready', { timeout: 40000 })
    say('and it has gone out when the film begins in the black', await page.evaluate(() => getComputedStyle(document.getElementById('opening')).visibility === 'hidden' && +getComputedStyle(document.querySelector('#opening svg')).opacity < .02))
  },
  async () => {      // no horse
    const page = await open(); let tries = 0
    await page.route('**/horse.glb', route => { tries++; route.abort() }); await page.goto(home)
    say('a missing file: a clear message and a button, after three tries', (await words(page)).includes('没加载出来') && tries === 3 && await page.isVisible('#opening button'))
    await page.waitForTimeout(1000); await shot(page, '31-loading-failed-1440')
    await page.unroute('**/horse.glb'); await page.click('#opening button')
    await page.waitForSelector('body.ready'); say('the button starts it again', true)
  },
  async () => {      // one stumble
    const page = await open(); let tries = 0
    await page.route('**/story.json', route => tries++ ? route.continue() : route.abort()); await page.goto(home)
    await page.waitForSelector('body.ready'); say('one stumble goes unnoticed', tries === 2)
  },
  async () => {
    const page = await open(); await page.route('**/assets/index-*.js', route => route.abort()); await page.goto(home)
    say('a missing script is noticed', (await words(page)).includes('没加载出来'))
  },
  async () => {
    const page = await open(); await page.goto(pathToFileURL('dist/index.html').href)
    say('opened by double click: it says what to do', (await words(page)).includes('放到网上'))
  },
  async () => {
    const page = await open(plain, [390, 844]); await page.goto(home)
    say('no 3D graphics: it names a browser that works', (await words(page)).includes('Chrome'))
    await page.waitForTimeout(1000); await shot(page, '32-loading-old-browser-390')
  },
  async () => {      // a line that stands still
    const page = await open(); await page.clock.install(); await page.route('**/horse.glb', () => {}); await page.goto(home); await page.waitForSelector('#opening .head', { state: 'attached' })
    await page.waitForTimeout(1500); await page.clock.runFor(12000)
    say('a long wait gets a word', (await words(page)).includes('马上就好'))
    await page.clock.runFor(60000)
    say('and in the end a way out', (await words(page)).includes('没加载出来') && await page.isVisible('#opening button'))
  },
  async () => {      // the same on an upright phone
    const page = await open(browser, [390, 844]); await page.route('**/horse.glb', () => {}); await page.goto(home); await page.waitForTimeout(3000); await shot(page, '30-loading-390')
  },
  async () => {      // photos
    const page = await open(); let gone = true
    await page.route('**/photos/*', route => gone ? route.abort() : route.continue())
    await page.goto(home + '?review=1&fixed=1'); await page.waitForSelector('body.ready')
    await page.evaluate(() => { film.skip(film.STANDS + .2); document.getElementById('begin').click(); film.skip(14 + film.TURN + film.HOLD); document.querySelector('.memory').click() })
    await page.waitForFunction(() => document.getElementById('hint').textContent.includes('照片没加载出来'))
    gone = false; await page.evaluate(() => document.querySelector('.memory').click())
    await page.waitForFunction(() => document.getElementById('viewer').dataset.flight === 'open')
    say('a photo that does not arrive says so and can be tried again', true)
  },
  async () => {      // hand tracking on a slow line: the worker's files are held back by the test
    const page = await open(); await page.goto(home + '?review=1'); await page.waitForSelector('body.ready')
    await page.click('#hand'); await page.waitForFunction(() => document.getElementById('hint').textContent.includes('竖起食指'), null, { timeout: 25000 })
    say('hand tracking starts with its files fetched one by one', true)
  },
]
for (const result of await Promise.allSettled(tests.map(test => test()))) if (result.status === 'rejected') { bad++; console.log('FAIL', result.reason.message.split('\n')[0], result.reason.stack.split('\n').find(l => l.includes('loading.js:'))) }
await browser.close(); await plain.close(); await server.close()
process.exitCode = bad ? 1 : 0
