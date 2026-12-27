# New Year 2027

[中文](README.zh-CN.md)

New Year 2027 is an interactive particle film in the browser that moves from 2026 to 2027. A question turns into 2026 and then a horse running along a rainbow road where memories open; a golden tunnel leads to a sheep, a castle and fireworks welcoming 2027.

[![New Year 2027: a question becomes 2026, a horse, a golden tunnel, a castle and fireworks](demo.webp)](https://jingluotan.github.io/new-year-2027/)

Live page: https://jingluotan.github.io/new-year-2027/

## How to watch

- **Click:** The film opens in darkness with a point of light that forms a question and waits for a click. An open photo closes with a click anywhere, Escape or its close button.
- **Lights:** Memory lights appear on both sides of the road as the horse runs. Click one to open its photo, date and short note; while it is open, the horse keeps running and new lights wait. Smaller blank lights are not clickable.
- **Arrow:** After the last light appears, an arrow lies flat at the far end of the road. Click it to send the horse into the golden tunnel and on to 2027.
- **Camera gestures:** Turn on the camera to move the cursor by raising your index finger, and click by folding it. Hand tracking loads only when switched on, and the camera picture never leaves the device. Everything can also be done with a mouse.

## Make your own

Open the studio with `studio.bat` (builds and serves `studio.html` on port 5271), or visit `/studio.html` under `npm run dev` (exporting needs a build).

- Edit the opening question, producer subtitle, closing line, welcome line, and left and right card words (up to six lines per side; an empty side stays empty).
- Add one to ten memories, each with a photo, date and short note.
- Drafts stay locally in your browser (IndexedDB), and photos are rotated and scaled locally; nothing is uploaded.
- Preview opens the film directly. Export packs a static website ZIP with the film files, subsetted fonts, `story.json` and photos, using relative paths that run from any web server subfolder (not by double-clicking local files).

## Run it

Requires npm and Node.js 20.19+ (20.x) or 22.12+.

```sh
npm install
npm run dev
npm run build
```

## Built with

- **Rendering & build:** three.js, Vite
- **Hand tracking:** MediaPipe Tasks Vision (Hand Landmarker)
- **Studio & export:** fflate, HarfBuzz / harfbuzzjs, woff2-encoder, meshoptimizer
- **Fonts & stroke order:** Cormorant Garamond, Playfair Display Italic, Noto Serif SC, Ma Shan Zheng, Great Vibes (SIL OFL 1.1); Make Me a Hanzi medians (Arphic Public License)

## Music credits

- 'Amberlight' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
- 'Soar' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au

## Licence

AGPL-3.0. Third-party licence texts are in `public/licenses/` and `public/fonts/`.

by jingluoyun
