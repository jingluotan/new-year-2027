// node tools/pack-horse.js [in.glb] [out.glb]   run it after models/horse.py: makes public/models/horse.glb about five times smaller.
// Quantised far below what the eye can see, then EXT_meshopt_compression. Readers get plain floats and normalised integers back.
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'

await MeshoptEncoder.ready
const FLOAT = 5126, UINT = 5125, USHORT = 5123, PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const [from = 'public/models/horse.glb', to = from] = process.argv.slice(2), file = readFileSync(from), long = file.readUInt32LE(12)
const json = JSON.parse(file.subarray(20, 20 + long)), bin = file.subarray(28 + long), chunks = [], views = []
if (json.extensionsUsed?.includes('EXT_meshopt_compression')) throw new Error(from + ' is packed already')
let size = 0, raw = 0
const read = i => {
  const a = json.accessors[i], at = (json.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0), kind = { 5121: Uint8Array, [USHORT]: Uint16Array, [UINT]: Uint32Array, [FLOAT]: Float32Array }[a.componentType]
  return new kind(new Uint8Array(bin.subarray(at, at + a.count * PARTS[a.type] * kind.BYTES_PER_ELEMENT)).buffer)
}
// `data`: filtered bytes, `stride` each.
function pack(i, data, stride, mode, filter) {
  const count = data.length / stride, code = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode)
  chunks.push(code, Buffer.alloc(-code.length & 3))
  json.accessors[i].bufferView = views.push({ buffer: 1, byteOffset: raw, byteLength: data.length, ...mode === 'ATTRIBUTES' && { byteStride: stride },
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: size, byteLength: code.length, byteStride: stride, count, mode, ...filter && { filter } } } }) - 1
  delete json.accessors[i].byteOffset
  raw += data.length + (-data.length & 3); size += code.length + (-code.length & 3)
}
function plain(i) {
  const data = Buffer.from(read(i).buffer)
  chunks.push(data, Buffer.alloc(-data.length & 3))
  json.accessors[i].bufferView = views.push({ buffer: 0, byteOffset: size, byteLength: data.length }) - 1
  delete json.accessors[i].byteOffset
  size += data.length + (-data.length & 3)
}

const done = new Set()
for (const { primitives: [part] } of json.meshes) {
  const index = Uint32Array.from(read(part.indices)), [remap, count] = MeshoptEncoder.reorderMesh(index, true, true)
  const accessor = json.accessors[part.indices]
  accessor.componentType = UINT
  pack(part.indices, new Uint8Array(index.buffer), 4, 'TRIANGLES')
  done.add(part.indices)
  for (const [name, i] of Object.entries(part.attributes)) {
    const a = json.accessors[i], parts = PARTS[a.type], old = read(i), sorted = new old.constructor(count * parts)
    remap.forEach((place, k) => { if (place !== 0xffffffff) sorted.set(old.subarray(k * parts, k * parts + parts), place * parts) })
    a.count = count
    done.add(i)
    if (name === 'POSITION') pack(i, MeshoptEncoder.encodeFilterExp(sorted, count, 12, 14, 'SharedVector'), 12, 'ATTRIBUTES', 'EXPONENTIAL')
    else if (name === 'NORMAL') {
      const four = new Float32Array(count * 4)
      for (let k = 0; k < count; k++) four.set(sorted.subarray(k * 3, k * 3 + 3), k * 4)
      pack(i, MeshoptEncoder.encodeFilterOct(four, count, 4, 8), 4, 'ATTRIBUTES', 'OCTAHEDRAL')
      Object.assign(a, { componentType: 5120, normalized: true })
    } else if (name === 'JOINTS_0') pack(i, new Uint8Array(sorted.buffer), 4, 'ATTRIBUTES')
    else {                                    // colours and weights: a byte each; the four weights keep the sum of one
      const top = a.componentType === FLOAT ? 1 : 65535, small = new Uint8Array(count * 4)
      for (let k = 0; k < count; k++) {
        const four = [...sorted.subarray(k * 4, k * 4 + 4)].map(v => Math.round(v / top * 255))
        if (name === 'WEIGHTS_0') four[four.indexOf(Math.max(...four))] += 255 - four.reduce((sum, v) => sum + v, 0)
        small.set(four, k * 4)
      }
      pack(i, small, 4, 'ATTRIBUTES')
      Object.assign(a, { componentType: 5121, normalized: true })
      delete a.min; delete a.max
    }
  }
}
// Movements: many channels share the same times, store those once.
const same = new Map()
json.accessors.forEach((a, i) => {
  if (done.has(i)) return
  const values = read(i), key = a.type + Buffer.from(values.buffer).toString('latin1')
  if (same.has(key)) { a.bufferView = same.get(key); delete a.byteOffset; return }
  const parts = PARTS[a.type]
  if (a.type === 'VEC4' && a.componentType === FLOAT && a.count > 8) {
    pack(i, MeshoptEncoder.encodeFilterQuat(values, a.count, 8, 14), 8, 'ATTRIBUTES', 'QUATERNION')
    Object.assign(a, { componentType: 5122, normalized: true }); delete a.min; delete a.max
  } else if (a.type === 'VEC3' && a.count > 8) pack(i, MeshoptEncoder.encodeFilterExp(values, a.count, parts * 4, 14, 'SharedVector'), parts * 4, 'ATTRIBUTES', 'EXPONENTIAL')
  else plain(i)
  same.set(key, a.bufferView)
})
json.bufferViews = views
json.buffers = [{ byteLength: size }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }]
json.extensionsUsed = [...json.extensionsUsed ?? [], 'EXT_meshopt_compression', 'KHR_mesh_quantization']
json.extensionsRequired = [...json.extensionsRequired ?? [], 'EXT_meshopt_compression', 'KHR_mesh_quantization']
let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)])
const head = Buffer.alloc(20), mid = Buffer.alloc(8)
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + size, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
mid.writeUInt32LE(size, 0); mid.writeUInt32LE(0x004e4942, 4)
const out = Buffer.concat([head, text, mid, ...chunks])
writeFileSync(to, out)
console.log(`${to}: ${(file.length / 1e6).toFixed(2)} MB -> ${(out.length / 1e6).toFixed(2)} MB, of that ${(text.length / 1e6).toFixed(2)} MB description`)
