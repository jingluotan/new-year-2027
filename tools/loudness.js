// node tools/loudness.js file.mp3 [from] [to]   loudness per second (dB) and the strongest onsets, decoded by Chrome
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const [file, from = 0, to = 1e9] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage()
await page.route('http://music.local/**', route => route.fulfill(route.request().url().endsWith('.mp3') ? { body: readFileSync(file), contentType: 'audio/mpeg' } : { body: '<p>', contentType: 'text/html' }))
await page.goto('http://music.local/')
const { length, level, low, onsets } = await page.evaluate(async () => {
  const rate = 22050, sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await (await fetch('/a.mp3')).arrayBuffer())
  const a = sound.getChannelData(0), b = sound.numberOfChannels > 1 ? sound.getChannelData(1) : a, hop = rate / 50, n = Math.floor(a.length / hop)
  const energy = new Float32Array(n), bass = new Float32Array(n), high = new Float32Array(n); let slow = 0
  for (let i = 0; i < n; i++) for (let k = i * hop; k < (i + 1) * hop; k++) { const x = (a[k] + b[k]) / 2; slow += (x - slow) * .035; energy[i] += x * x / hop; bass[i] += slow * slow / hop; high[i] += (x - slow) ** 2 / hop }
  const db = x => 10 * Math.log10(x + 1e-9), per = (e, s) => { const out = []; for (let i = 0; i + 50 * s <= n; i += 50 * s) { let sum = 0; for (let k = 0; k < 50 * s; k++) sum += e[i + k]; out.push(+db(sum / 50 / s).toFixed(1)) } return out }
  const rise = Array.from(energy, (_, i) => i < 6 ? 0 : Math.max(0, db(bass[i]) - db((bass[i - 2] + bass[i - 3] + bass[i - 4] + bass[i - 5]) / 4)) + Math.max(0, db(high[i]) - db((high[i - 2] + high[i - 3] + high[i - 4] + high[i - 5]) / 4)))
  const onsets = []
  for (let i = 8; i < n - 8; i++) if (energy[i] > 1e-4 && rise[i] > 7 && rise[i] === Math.max(...rise.slice(i - 8, i + 9))) onsets.push([+(i / 50).toFixed(2), +rise[i].toFixed(1), +db(energy[i]).toFixed(1)])
  return { length: sound.duration, level: per(energy, 1), low: per(bass, 1), onsets }
})
await browser.close()
console.log(`${length.toFixed(1)} s`)
level.forEach((v, i) => { if (i >= from && i <= to) console.log(String(i).padStart(4), String(v).padStart(6), String(low[i]).padStart(6), '#'.repeat(Math.max(0, Math.round((v + 45) * 1.5)))) })
console.log('onsets (time, strength, level):', onsets.filter(o => o[0] >= from && o[0] <= to).sort((a, b) => b[1] - a[1]).slice(0, 40).sort((a, b) => a[0] - b[0]).map(o => o.join('/')).join('  '))
