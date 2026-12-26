// Paints public/photos/*.jpg from tools/photos.html.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.goto(new URL('photos.html', import.meta.url).href)
for (const name of await page.evaluate(() => window.names)) {
  await writeFile(`public/photos/${name}.jpg`, Buffer.from(await page.evaluate(n => window.paint(n), name), 'base64'))
}
if (process.argv[2]) await page.evaluate(async () => {
  const sheet = document.createElement('canvas'); sheet.width = 1500; sheet.height = 668
  for (const [i, name] of window.names.entries()) { window.paint(name); sheet.getContext('2d').drawImage(document.getElementById('c'), i % 3 * 500, Math.floor(i / 3) * 334, 500, 334) }
  document.body.replaceChildren(sheet); document.body.style.margin = 0
}), await page.setViewportSize({ width: 1500, height: 668 }), await page.screenshot({ path: process.argv[2] })
await browser.close()
