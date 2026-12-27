# New Year 2027

[English](README.md)

这是一部在浏览器里播放的交互式粒子短片，从 2026 年马年走到 2027 年羊年。开篇的一句话会化作 2026，再聚成一匹奔跑在彩虹路上的小马，沿途陆续亮起可以点开的回忆；穿过金色时光隧道后，小羊、城堡和烟花一起迎接 2027。

[![New Year 2027 演示：一句话化作 2026、小马、金色隧道、城堡和烟花](demo.webp)](https://jingluotan.github.io/new-year-2027/)

在线观看：https://jingluotan.github.io/new-year-2027/

## 观看方式

- **点击**：黑暗里先出现一点光，聚成开场问题后等待一次点击。照片打开时，点任意位置、按 Esc 或点关闭按钮都会收回。
- **光点**：小马奔跑时，彩虹路两侧会陆续出现光点。点开有内容的光点，能看到照片、日期和一句话；看照片期间小马照常跑着，新光点会先停下来等你关掉。较小的空白光点不能点。
- **箭头**：全部光点出现后，道路尽头会出现一个贴着路面的箭头。点它，小马就会跑进金色隧道，去往 2027。
- **摄像头手势**：开启摄像头后，竖起食指移动光标，弯折食指就是点击。手势识别只有开启摄像头时才会加载，画面不会离开本机。只用鼠标也能完成所有操作。

## 制作自己的版本

运行 `studio.bat` 会构建并在本地 `5271` 端口打开编辑器 `studio.html`；跑 `npm run dev` 时也能访问 `/studio.html`，但导出前需要先构建。

- 可以修改开场问题、署名、结尾寄语、新年欢迎语，以及城堡左右两侧的卡片文字（每侧最多六行，留空就不显示）。
- 可以添加 1 到 10 段回忆，每段配一张照片、日期和一句话。
- 照片在浏览器本地扶正并缩放，草稿存在当前浏览器的 IndexedDB 里，不会上传。
- 点预览就能直接看成片。导出会打包成一个静态网站 ZIP，包含网页文件、子集化字体、`story.json` 和照片；路径全是相对的，放到网站任意子目录都能跑（不能直接双击本地文件打开）。

## 本地运行

需要 npm 和 Node.js 20.19 以上的 20.x 版本，或 22.12 及以上版本。

```sh
npm install
npm run dev
npm run build
```

## 技术栈与字体

- 渲染与构建：three.js、Vite
- 手势识别：MediaPipe Tasks Vision（Hand Landmarker）
- 编辑器与导出：fflate、HarfBuzz / harfbuzzjs、woff2-encoder、meshoptimizer
- 字体与笔顺：Cormorant Garamond、Playfair Display Italic、Noto Serif SC、马善政（Ma Shan Zheng）、Great Vibes（SIL OFL 1.1）；Make Me a Hanzi 笔顺数据（Arphic Public License）

## 音乐署名

- 'Amberlight' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
- 'Soar' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au

## 协议

AGPL-3.0。第三方组件与字体的许可文件在 `public/licenses/` 和 `public/fonts/`。

by jingluoyun
