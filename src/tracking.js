import { Fold } from './fold.js'

// Camera on and off, and one hand per frame. The mouse keeps working whatever happens here.
export function tracking(button, texts, base, inform, aim) {
  let active
  const fold = new Fold()
  function label(text) { button.setAttribute('aria-label', text); button.title = text }
  function stop(failed = false) {
    const session = active
    active = null
    fold.reset()
    clearTimeout(session?.timer)
    session?.worker?.terminate()
    session?.stream?.getTracks().forEach(track => track.stop())
    button.setAttribute('aria-pressed', 'false')
    label(texts.cameraOn)
    if (session) inform(failed ? texts.cameraFailed : '')
  }
  async function start() {
    const session = active = {}
    const fail = () => { if (active === session) stop(true) }
    button.setAttribute('aria-pressed', 'true')
    label(texts.cameraOff)
    inform(texts.cameraStarting)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
      })
      if (active !== session) return stream.getTracks().forEach(track => track.stop())
      session.stream = stream
      stream.getVideoTracks()[0].onended = fail
      const video = document.createElement('video')
      video.muted = video.playsInline = true
      video.srcObject = stream
      await video.play()
      if (active !== session) return
      const worker = session.worker = new Worker(new URL('./tracking.worker.js', import.meta.url), { type: 'module' })
      worker.onerror = fail
      let last = -1
      async function frame() {
        if (active !== session) return
        if (document.hidden || video.currentTime === last) return requestAnimationFrame(frame)
        last = video.currentTime
        try {
          const bitmap = await createImageBitmap(video)
          if (active !== session) return bitmap.close()
          worker.postMessage({ bitmap, time: performance.now() }, [bitmap])
        } catch { fail() }
      }
      // Give up when nothing has moved for a while, not when a slow line needs its time.
      const patience = () => { clearTimeout(session.timer); session.timer = setTimeout(fail, 25000) }
      patience()
      let told = 0
      const since = performance.now()
      worker.onmessage = ({ data }) => {
        if (active !== session) return
        if (data.error) return fail()
        if (data.share !== undefined) {
          patience()
          const percent = Math.floor(data.share * 20) * 5
          if (percent > told && performance.now() - since > 1200) inform(`${texts.cameraStarting} ${told = percent}%`)
          return
        }
        if (data.ready) {
          clearTimeout(session.timer)
          inform(texts.cameraReady)
        } else {
          const result = fold.sample(data.hand, data.time, video.videoWidth / video.videoHeight)
          if (result && !document.hidden) aim(result)
        }
        requestAnimationFrame(frame)
      }
      worker.postMessage({ model: new URL(base + 'vision/hand_landmarker.task', location.href).href })
    } catch { fail() }
  }
  stop()
  button.onclick = () => active ? stop() : start()
  addEventListener('pointermove', () => fold.reset())
  addEventListener('pagehide', () => stop())
  document.addEventListener('visibilitychange', () => fold.reset())
}
