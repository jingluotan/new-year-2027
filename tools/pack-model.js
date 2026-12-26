// node tools/pack-model.js in.glb out.glb[.gz]   makes a GLB with integer attributes much smaller (EXT_meshopt_compression, lossless)
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptEncoder } from 'meshoptimizer'

await MeshoptEncoder.ready
const [from, to] = process.argv.slice(2), file = readFileSync(from), long = file.readUInt32LE(12)
const json = JSON.parse(file.subarray(20, 20 + long)), bin = file.subarray(28 + long), chunks = []
let size = 0, raw = 0
const put = bytes => { const at = size; chunks.push(bytes); size += bytes.length; const pad = -size & 3; if (pad) { chunks.push(Buffer.alloc(pad)); size += pad } return at }
const bytes = i => { const a = json.accessors[i], view = json.bufferViews[a.bufferView]; return new Uint8Array(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength)) }
for (const { primitives } of json.meshes) for (const part of primitives) {
  const index = new Uint32Array(bytes(part.indices).slice().buffer), [remap, count] = MeshoptEncoder.reorderMesh(index, true, true)
  const pack = (i, data, stride, mode) => {
    const code = MeshoptEncoder.encodeGltfBuffer(data, data.length / stride, stride, mode), view = json.bufferViews[json.accessors[i].bufferView]
    const byteOffset = raw; raw += data.length + (-data.length & 3)
    Object.assign(view, { buffer: 1, byteOffset, byteLength: data.length, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: put(code), byteLength: code.length, byteStride: stride, count: data.length / stride, mode } } })
  }
  pack(part.indices, new Uint8Array(index.buffer), 4, 'TRIANGLES')
  for (const i of Object.values(part.attributes)) {
    const stride = json.bufferViews[json.accessors[i].bufferView].byteStride, old = bytes(i), data = new Uint8Array(count * stride)
    remap.forEach((place, k) => { if (place !== 0xffffffff) data.set(old.subarray(k * stride, k * stride + stride), place * stride) })
    json.accessors[i].count = count
    pack(i, data, stride, 'ATTRIBUTES')
  }
}
json.buffers = [{ byteLength: size }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }]
for (const key of ['extensionsUsed', 'extensionsRequired']) json[key] = [...json[key] ?? [], 'EXT_meshopt_compression']
let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)])
const head = Buffer.alloc(20), mid = Buffer.alloc(8)
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + size, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
mid.writeUInt32LE(size, 0); mid.writeUInt32LE(0x004e4942, 4)
const all = Buffer.concat([head, text, mid, ...chunks]), out = to.endsWith('.gz') ? gzipSync(all, { level: 9 }) : all
writeFileSync(to, out)
console.log(`${to}: ${(file.length / 1e6).toFixed(1)} MB -> ${(out.length / 1e6).toFixed(1)} MB`)
