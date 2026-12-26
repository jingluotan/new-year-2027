// Adapted from Everlight: HarfBuzz keeps the glyphs of the given characters and drops the rest.
import wasmUrl from 'harfbuzzjs/dist/harfbuzz-subset.wasm?url'

let ready
const load = () => ready ??= fetch(wasmUrl).then(answer => answer.arrayBuffer()).then(bytes => WebAssembly.instantiate(bytes))
  .then(({ instance }) => { instance.exports._initialize(); return instance.exports })
  .catch(error => { ready = undefined; throw error })

export async function subsetFont(data, points) {
  const hb = await load(), input = hb.hb_subset_input_create_or_fail(), address = hb.malloc(data.length)
  let source, face, result, output
  try {
    new Uint8Array(hb.memory.buffer, address, data.length).set(data)
    source = hb.hb_blob_create(address, data.length, 1, 0, 0)   // 1: the bytes stay ours
    face = hb.hb_face_create(source, 0)
    const wanted = hb.hb_subset_input_unicode_set(input)
    for (const point of points) hb.hb_set_add(wanted, point)
    result = hb.hb_subset_or_fail(face, input)
    if (!result) throw new Error('The font could not be reduced.')
    output = hb.hb_face_reference_blob(result)
    const size = hb.hb_blob_get_length(output)
    if (!size) throw new Error('The reduced font is empty.')
    return new Uint8Array(hb.memory.buffer, hb.hb_blob_get_data(output, 0), size).slice()
  } finally {
    if (output) hb.hb_blob_destroy(output)
    if (result) hb.hb_face_destroy(result)
    if (face) hb.hb_face_destroy(face)
    if (source) hb.hb_blob_destroy(source)
    hb.hb_subset_input_destroy(input)
    hb.free(address)
  }
}
