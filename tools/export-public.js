// node tools/export-public.js <empty-directory>
// The private checkout and an exported source checkout both support this command.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicText } from './public-metadata.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const files = [
  'index.html', 'studio.html', 'vite.config.js', 'package.json', 'package-lock.json',
  'start.bat', 'studio.bat', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md',
  'docs/credits.md', 'docs/studio.md', 'public/story.json', 'models/words.npz',
  'public/vision/hand_landmarker.task', 'public/fonts/hanzi-medians.bin',
]
const folders = {
  src: /\.(js|css|json)$/,
  'src/act3': /\.js$/,
  tests: /\.js$/,
  tools: /\.(js|html)$/,
  models: /\.py$/,
  'models/points': /\.glb$/,
  'public/models': /\.glb$/,
  'public/photos': /\.(jpe?g|png)$/,
  'public/music': /\.mp3$/,
  'public/licenses': /\.txt$/,
  'public/fonts': /(-OFL\.txt|\.woff2)$/,
}

export function privacyCheck(terms) {
  const rules = terms.split(/\r?\n/).map((line, i) => {
    const term = line.trim()
    if (!term) return
    const pattern = term.startsWith('/') && term.endsWith('/') ? term.slice(1, -1)
      : term.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    try { return new RegExp(pattern, 'iu') }
    catch { throw new Error('.local/private-terms.txt:' + (i + 1) + ': invalid pattern') }
  }).filter(Boolean)
  if (!rules.length) throw new Error('Empty .local/private-terms.txt')
  return line => {
    const clean = line.replace(/\\u([\da-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
      .normalize('NFKC').replaceAll('\\\\', '\\')
    if (/[a-z]:[\\/]users[\\/]/i.test(clean)) return 'Windows user directory'
    const emails = clean.match(/[\p{L}\p{N}_.%+-]+@[\p{L}\p{N}_.-]+\.[\p{L}]{2,}/giu) ?? []
    if (emails.some(email => !/^[\w.+-]+@users\.noreply\.github\.com$/i.test(email))) return 'email address'
    if (rules.some(rule => rule.test(clean))) return 'private term'
  }
}

function local(path) {
  let current = root
  for (const component of path.split('/')) {
    current = join(current, component)
    if (lstatSync(current).isSymbolicLink()) throw new Error(path + ':1: symbolic link')
  }
  return current
}

export function exportPublic(destination) {
  const terms = '.local/private-terms.txt'
  if (!existsSync(join(root, terms))) throw new Error('Missing ' + terms)
  const check = privacyCheck(readFileSync(local(terms), 'utf8'))
  if (!destination) throw new Error('Usage: node tools/export-public.js <empty-directory>')
  const target = resolve(destination)
  if (existsSync(target) && (lstatSync(target).isSymbolicLink() || readdirSync(target).length)) {
    throw new Error('Destination must be an empty directory')
  }

  const paths = new Map(files.map(path => [path, path]))
  for (const file of ['README.md', 'README.zh-CN.md', 'cover.jpg', 'demo.webp']) {
    paths.set(file, existsSync(join(root, 'docs/public')) ? 'docs/public/' + file : file)
  }
  for (const [folder, pattern] of Object.entries(folders)) {
    for (const file of readdirSync(local(folder))) {
      if (/^[\w.-]+$/.test(file) && !file.startsWith('.') && pattern.test(file)) {
        paths.set(folder + '/' + file, folder + '/' + file)
      }
    }
  }

  // Write only the bytes we checked, and only after all files have passed.
  const output = new Map(), problems = []
  for (const [name, source] of paths) {
    try {
      const data = readFileSync(local(source))
      const lines = publicText(name, data).split(/\r\n?|\n/)
      if (check(name)) problems.push(source + ':1: private filename')
      lines.forEach((line, i) => {
        const reason = check(line)
        if (reason) problems.push(source + ':' + (i + 1) + ': ' + reason)
      })
      output.set(name, data)
    } catch (error) {
      problems.push(source + ':1: ' + (error.code ?? error.message))
    }
  }
  if (problems.length) throw new Error(problems.join('\n'))
  for (const [name, data] of output) {
    const path = join(target, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data, { flag: 'wx' })
  }
  return output.size
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log('Exported', exportPublic(process.argv[2]), 'files')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
