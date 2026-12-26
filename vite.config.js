import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// The studio packs the finished film in the browser, so the build has to say which files belong to it:
// everything except the studio itself, the sample photos, the sample story and the complete Chinese font:
// the export makes a small one (src/studio-fonts.js).
const filmFiles = {
  name: 'film-files',
  apply: 'build',
  generateBundle: { order: 'post', handler(_, bundle) {
    // The public source tree puts the README and its cover at the root.
    const cover = existsSync('docs/public/cover.jpg') ? 'docs/public/cover.jpg' : 'cover.jpg'
    for (const fileName of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'cover.jpg']) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(fileName === 'cover.jpg' ? cover : fileName) })
    }
    const reach = page => {
      const seen = new Set(), visit = name => {
        if (seen.has(name) || !bundle[name]) return
        seen.add(name)
        const { imports = [], dynamicImports = [], viteMetadata } = bundle[name]
        for (const next of [...imports, ...dynamicImports, ...viteMetadata?.importedCss ?? [], ...viteMetadata?.importedAssets ?? []]) visit(next)
      }
      for (const chunk of Object.values(bundle)) if (chunk.isEntry && chunk.facadeModuleId?.endsWith(page)) visit(chunk.fileName)
      return seen
    }
    const film = reach('/index.html'), studio = [...reach('/studio.html')].filter(name => !film.has(name))
    const built = Object.keys(bundle).filter(name => name !== 'studio.html' && !studio.includes(name) && !/noto-serif-sc|all-fonts/.test(name))
    const still = readdirSync('public', { recursive: true, withFileTypes: true }).filter(file => file.isFile())
      .map(file => `${file.parentPath}/${file.name}`.replaceAll('\\', '/').replace(/^public\//, ''))
      .filter(name => name !== 'story.json' && !name.startsWith('photos/'))
    this.emitFile({ type: 'asset', fileName: 'film-files.json', source: JSON.stringify([...new Set(['index.html', ...built, ...still])]) })
  } },
}

export default defineConfig({
  base: './',
  plugins: [filmFiles],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'studio.html'] } },
})
