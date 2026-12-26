// The outline of a drawing as closed loops, for lines of light that run along it. Marching squares on a grid of coverage values, 0 to 1.
export function outline(value, width, height, level = .5) {
  const at = (x, y) => x < 0 || y < 0 || x >= width || y >= height ? 0 : value[y * width + x], next = new Map()
  // Every crossing sits on one edge of the grid; `key` names that edge, so that the pieces of neighbouring cells find each other.
  const key = (x, y, down) => ((y + 1) * (width + 2) + x + 1) * 2 + down
  const point = new Map()
  const cross = (x, y, down) => {
    const k = key(x, y, down), a = at(x, y), b = down ? at(x, y + 1) : at(x + 1, y), s = (level - a) / (b - a)
    if (!point.has(k)) point.set(k, down ? [x, y + s] : [x + s, y])
    return k
  }
  for (let y = -1; y < height; y++) for (let x = -1; x < width; x++) {
    const code = (at(x, y) > level) | (at(x + 1, y) > level) << 1 | (at(x + 1, y + 1) > level) << 2 | (at(x, y + 1) > level) << 3
    if (!code || code === 15) continue
    const top = () => cross(x, y, 0), right = () => cross(x + 1, y, 1), bottom = () => cross(x, y + 1, 0), left = () => cross(x, y, 1)
    // The ink always lies on the right of the way.
    const lines = { 1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, bottom]], 5: [[left, top], [right, bottom]], 6: [[top, bottom]], 7: [[left, bottom]],
      8: [[bottom, left]], 9: [[bottom, top]], 10: [[top, right], [bottom, left]], 11: [[bottom, right]], 12: [[right, left]], 13: [[right, top]], 14: [[top, left]] }[code]
    for (const [from, to] of lines) next.set(from(), to())
  }
  const loops = []
  while (next.size) {
    const loop = [], [first] = next.keys()
    for (let k = first; next.has(k);) { loop.push(point.get(k)); const to = next.get(k); next.delete(k); k = to }
    if (loop.length > 8) loops.push(loop)
  }
  return loops
}
// The same loop with points at equal distances.
export function even(loop, step) {
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), all = [...loop, loop[0]], long = all.slice(1).reduce((sum, p, i) => sum + far(p, all[i]), 0)
  const count = Math.max(8, Math.round(long / step)), out = []
  let i = 0, gone = 0
  for (let n = 0; n < count; n++) {
    const want = n / count * long
    while (i < all.length - 2 && gone + far(all[i], all[i + 1]) < want) gone += far(all[i], all[++i])
    const s = Math.min(1, (want - gone) / (far(all[i], all[i + 1]) || 1))
    out.push([all[i][0] + (all[i + 1][0] - all[i][0]) * s, all[i][1] + (all[i + 1][1] - all[i][1]) * s])
  }
  return { points: out, long }
}
