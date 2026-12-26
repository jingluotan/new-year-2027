# Third-party notices

New Year 2027 is released under AGPL-3.0-only. See LICENSE and NOTICE for its terms and the parts adapted from [Everlight](https://github.com/jingluotan/christmas-tree). The following works retain their own licences. Paths below are relative to `public/` in the source tree and to the site root in a build or a studio ZIP.

## Music

Both recordings are included in full, encoded at a lower bit rate. Playback uses excerpts and fades. Keep both credits with the film and in any published video description.

- ['Amberlight'](https://www.scottbuckley.com.au/library/amberlight/) by Scott Buckley - released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). www.scottbuckley.com.au
- ['Soar'](https://www.scottbuckley.com.au/library/soar/) by Scott Buckley - released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). www.scottbuckley.com.au

## Fonts and handwriting

All five typefaces use the SIL Open Font License 1.1. The studio subsets Chinese text for each export.

| Typeface | Authors | Licence file |
| --- | --- | --- |
| Cormorant Garamond | The Cormorant Project Authors | `fonts/cormorantgaramond-OFL.txt` |
| Playfair Display Italic | The Playfair Display Project Authors | `fonts/playfairdisplay-OFL.txt` |
| Noto Serif SC | Google and Adobe | `fonts/notoserifsc-OFL.txt` |
| Ma Shan Zheng | The Ma Shan Zheng Project Authors | `fonts/mashanzheng-OFL.txt` |
| Great Vibes | The Great Vibes Pro Project Authors | `fonts/greatvibes-OFL.txt` |

The handwriting animation uses stroke medians from the graphics in [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), derived from Arphic PL KaitiM GB and UKai under the Arphic Public License. See `licenses/makemeahanzi.txt` and `licenses/arphic.txt`. The dictionary is excluded.

## Rendering, tracking and studio

| Component | Use and licence | Files in `licenses/` |
| --- | --- | --- |
| [three.js](https://threejs.org/) 0.183.2 | Renderer and loaders, MIT | `three.txt` |
| [meshoptimizer](https://meshoptimizer.org/) | Mesh decoder included with three.js, copyright 2016–2025 Arseny Kapoulkine, MIT | `meshoptimizer.txt` |
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.32 | Hand tracking worker, JavaScript loader and WebAssembly runtime, Apache-2.0 | `mediapipe.txt` |
| [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) | `vision/hand_landmarker.task` contains `hand_detector.tflite` and `hand_landmarks_detector.tflite`, Apache-2.0 ([Google model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf)) | `mediapipe.txt` |
| [fflate](https://www.npmjs.com/package/fflate) 0.8.4 | ZIP creation, MIT | `fflate.txt` |
| [harfbuzzjs](https://www.npmjs.com/package/harfbuzzjs) 1.6.4 and HarfBuzz | WebAssembly font subsetting, MIT and Old MIT, including [Unicode data](https://www.unicode.org/license.txt) | `harfbuzzjs.txt`, `harfbuzz.txt`, `unicode.txt` |
| [woff2-encoder](https://www.npmjs.com/package/woff2-encoder) 2.0.0 | WebAssembly font compression, MIT. Based on Google's WOFF2 and Brotli, with the initial port by fontello/wawoff2 | `woff2-encoder.txt`, `woff2.txt`, `brotli.txt` |

## Development

Vite 7.3.8, Rollup 4.71.1 and esbuild 0.28.2 build the site. Meshoptimizer 1.3.0 packs the models. These packages use the MIT licence. Browser tests use playwright-core 1.66.1 under Apache-2.0. The lockfile records the dependency versions and the installed packages carry their notices.
