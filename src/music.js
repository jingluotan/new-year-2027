// The score. It starts with the first click, because browsers allow no sound before one.
import { falling } from './fade.js'

const LEVEL = .75

export function createMusic(button, url, texts) {
  const audio = new Audio()
  audio.preload = 'auto'
  const load = () => { if (!audio.src) audio.src = url }
  audio.loop = true       // whoever stays with the photos longer than the track lasts still leaves with music
  // iPhones leave the volume to their buttons and ignore this. There the track goes through a gain node instead.
  audio.volume = .5
  const sinks = audio.volume === .5
  let ear = null, gain = null
  let wanted = false, level = 0, target = 0, speed = 1, fade = null
  const label = () => {
    const text = audio.muted ? texts.soundOn : texts.soundOff
    button.setAttribute('aria-pressed', audio.muted)
    button.setAttribute('aria-label', text)
    button.title = text
  }
  // A folded finger does not count as a click for the browser; then the next real one starts it.
  const play = () => { if (wanted && !document.hidden) { open(); audio.play().catch(() => {}) } }
  // The gain node: made with a click, and only used once it really runs. Until then, or if it is refused, the track plays directly.
  function open() {
    if (sinks || ear?.state === 'running') return
    try {
      if (!ear) {
        if (navigator.audioSession) navigator.audioSession.type = 'playback'      // like the track itself: heard whatever the ring switch says
        ear = new AudioContext()
        ear.onstatechange = route
      }
      ear.resume().then(route, () => {})
    } catch (error) { console.warn('Music:', error.message) }
  }
  function route() {
    if (gain || ear.state !== 'running') return
    try {
      const node = ear.createGain()
      node.gain.value = audio.muted ? 0 : level
      node.connect(ear.destination)
      ear.createMediaElementSource(audio).connect(node)
      gain = node
    } catch (error) { console.warn('Music:', error.message) }
  }
  const apply = () => { if (gain) gain.gain.value = audio.muted ? 0 : level; else audio.volume = level }
  button.onclick = () => { audio.muted = !audio.muted; label(); play(); if (gain) apply() }
  addEventListener('pointerdown', () => { if (audio.paused) play() })
  // A finger only counts for an iPhone when it leaves the glass.
  if (!sinks) for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => { if (audio.paused || ear?.state !== 'running') play() })
  document.addEventListener('visibilitychange', () => document.hidden ? audio.pause() : play())
  label()
  return {
    audio,
    get ear() { return gain && ear },       // unlocked by the click: 'Soar' may play through it too
    get level() { return gain ? gain.gain.value : audio.volume },
    load,         // called once the opening is there: nothing may slow that down
    start() { load(); wanted = true; target = LEVEL; speed = LEVEL / 2.5; audio.volume = 0; play() },
    swell(share, seconds) { if (target) { target = Math.min(1, LEVEL * share); speed = Math.abs(target - level) / seconds } },
    fadeOut(seconds) { target = 0; fade = { from: level, seconds, past: 0 } },
    update(dt) {
      if (!wanted) return
      if (fade) level = fade.from * falling((fade.past += dt) / fade.seconds)
      else level = target > level ? Math.min(target, level + speed * dt) : Math.max(target, level - speed * dt)
      apply()
      if (target === 0 && level === 0) { wanted = false; audio.pause() }
    },
  }
}
