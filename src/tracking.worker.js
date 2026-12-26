// Adapted from Everlight's offline-hand-worker and hand-model.
import { HandLandmarker } from '@mediapipe/tasks-vision'
import { fetchFile } from './fetch.js'
import loader from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasm from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'

let detector
self.onmessage = async ({data}) => {
  const { bitmap, time, model } = data
  try {
    if (model) {
      // MediaPipe loads this script with importScripts, which module workers do not allow.
      // It declares a global, so it has to run in the global scope.
      // Nineteen megabytes in all: say how far it is, so nobody takes a slow line for a broken camera.
      const shares = [0, 0], part = i => share => { shares[i] = share; self.postMessage({ share: .6 * shares[0] + .4 * shares[1] }) }
      const [script, engine, hand] = await Promise.all([
        fetchFile(new URL(loader, self.location.href)), fetchFile(new URL(wasm, self.location.href), part(0)), fetchFile(model, part(1)),
      ]);
      (0, eval)(new TextDecoder().decode(script))
      self.ModuleFactory ??= ModuleFactory
      detector = await HandLandmarker.createFromOptions({
        wasmLoaderPath: '',
        wasmBinaryPath: URL.createObjectURL(new Blob([engine], { type: 'application/wasm' })),
      }, {
        baseOptions: { modelAssetBuffer: hand, delegate: 'CPU' },
        canvas: new OffscreenCanvas(1,1),
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .6,
      })
      self.postMessage({ready:true})
    } else {
      const result = detector.detectForVideo(bitmap, time)
      self.postMessage({hand: result.landmarks[0], time})
    }
  } catch (error) {
    self.postMessage({error:String(error)})
  } finally {
    bitmap?.close()
  }
}
