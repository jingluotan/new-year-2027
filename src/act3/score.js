// 'Soar' under act 3: one unbroken line from the sheep to the giant firework and on. It never ends: see `stretch` in timeline.js.
import { rising } from '../fade.js'
import { fetchFile } from '../fetch.js'
import { COMES, FADE, level, stretch, stretchAt } from './timeline.js'

export function createScore(url, isMuted, borrow = () => null) {
  // It is decoded ahead of time; the player itself is made when act 3 begins, because before a click browsers allow none.
  // `borrow`: the one an iPhone has unlocked already. A new one would wait there for the next touch.
  let ear = null, out, sound = null, playing = [], laid = 0, began = 0, wanted = null, entered = 0
  const ready = fetchFile(url).then(bytes => new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer)).then(buffer => { sound = buffer; if (wanted !== null) begin() }).catch(error => console.warn('Score:', error.message))
  const wake = () => { if (ear && wanted !== null && !document.hidden && ear.state !== 'running') ear.resume().catch(() => {}) }
  addEventListener('pointerdown', wake); addEventListener('keydown', wake)
  document.addEventListener('visibilitychange', () => document.hidden ? ear?.suspend() : wake())
  // One stretch of the endless score, with its own rise and fall; the sum of two neighbours stays equally loud.
  const curve = down => Float32Array.from({ length: 33 }, (_, i) => down ? Math.cos(i / 32 * Math.PI / 2) : Math.sin(i / 32 * Math.PI / 2))
  function lay(n) {
    const { at, from, until } = stretch(n), gain = ear.createGain(), now = ear.currentTime - began, rise = at - FADE / 2, fall = until - FADE / 2
    gain.connect(out)
    if (n && now < rise) { gain.gain.value = 0; gain.gain.setValueCurveAtTime(curve(false), began + rise, FADE) }
    if (now < fall) gain.gain.setValueCurveAtTime(curve(true), began + fall, FADE)
    const source = ear.createBufferSource(), begin = n ? Math.max(now, rise) : Math.max(now, 0)
    source.buffer = sound
    source.connect(gain)
    source.start(began + begin, from + begin - at)
    source.stop(began + until + FADE / 2)
    source.onended = () => { playing = playing.filter(other => other !== source); source.disconnect(); gain.disconnect() }
    playing.push(source)
    laid = n
  }
  function begin() {
    if (!sound) return
    if (!ear) {
      ear = borrow() ?? new AudioContext(); out = ear.createGain()
      out.connect(ear.destination); out.gain.value = 0
      entered = ear.currentTime
    }
    for (const source of playing) { source.onended = null; source.stop(); source.disconnect() }
    playing = []
    began = ear.currentTime - wanted
    lay(stretchAt(wanted))
    wake()
  }
  return {
    ready,
    start(t = 0) { wanted = t; begin() },
    get playing() { return !!ear && ear.state === 'running' },
    // Seconds of the act according to the ear; the picture follows it.
    get clock() { return this.playing ? ear.currentTime - began : null },
    // For the review: how loud it is, every quarter of a second.
    async listen(seconds) {
      const meter = ear.createAnalyser(), data = new Float32Array(meter.fftSize = 8192), list = []
      out.connect(meter)
      while (list.length < seconds * 4) { await new Promise(next => setTimeout(next, 250)); meter.getFloatTimeDomainData(data); list.push(Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)) }
      out.disconnect(meter)
      return list
    },
    get voices() { return playing.length },
    get level() { return out?.gain.value ?? 0 },
    update(t) {
      wanted = wanted === null ? null : t
      if (!ear) return
      if (ear.currentTime - began > stretch(laid).until - 12) lay(laid + 1)      // the next one is laid down well ahead
      // It always comes in softly, also when it was loaded late.
      const target = isMuted() ? 0 : level(t) * rising((ear.currentTime - entered) / COMES)
      out.gain.value += (target - out.gain.value) * (isMuted() ? .3 : .6)
    },
  }
}
