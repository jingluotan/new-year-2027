import { AnimationMixer, Group, LoopOnce, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { fetchFile } from './fetch.js'
import { randomSource } from './random.js'

export const BODY = 0, DETAIL = 1, HAIR = 2

export async function loadHorse(url, progress) {
  const bytes = await fetchFile(url, progress), model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '')
  let mesh
  model.scene.traverse(object => { if (object.isSkinnedMesh) mesh ??= object })
  // Never drawn in colour. It only hides what is behind the horse, so the body reads as solid.
  mesh.material = new MeshBasicMaterial({
    colorWrite: false, alphaHash: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4,
  })
  mesh.frustumCulled = false
  mesh.renderOrder = -5
  mesh.skeleton.computeBoneTexture()
  const group = new Group()
  group.add(model.scene)
  const mixer = new AnimationMixer(model.scene)
  const action = name => mixer.clipAction(model.animations.find(clip => clip.name === name))
  const run = action('run').play(), leap = action('leap')
  leap.setLoop(LoopOnce)
  leap.clampWhenFinished = true
  let leaping = -1, gallopPace
  const bone = name => mesh.skeleton.bones.find(bone => bone.name === name), hooves = ['fore4_l', 'fore4_r', 'hind4_l', 'hind4_r'].map(bone)
  const chest = mesh.skeleton.bones.filter(bone => /spine|chest|body|pelvis|hip|neck/i.test(bone.name)), joint = new Vector3()
  return {
    group, mesh,
    // Where the four hooves are, and how near to the ground (w: 1 on it, 0 in the air).
    tread(out) { hooves.forEach((hoof, i) => { joint.setFromMatrixPosition(hoof.matrixWorld); const high = (joint.y - group.position.y) / group.scale.y; out[i].set(joint.x, joint.y, joint.z, Math.min(1, Math.max(0, (.34 - high) / .2))) }) },
    get clip() { return leaping >= 0 ? 'leap' : 'run' },
    get time() { return run.time },
    // Middle of the body, measured from the point the horse stands on.
    centre(out) {
      out.set(0, 0, 0)
      for (const bone of chest) out.add(joint.setFromMatrixPosition(bone.matrixWorld))
      return out.divideScalar(chest.length).sub(group.position)
    },
    // After the group has been moved: bring the skeleton along in the same frame.
    follow() {
      group.updateMatrixWorld(true)
      mesh.skeleton.update()
    },
    leap(pace) { leaping = 0; gallopPace = pace; leap.reset().play() },
    update(dt) {
      if (leaping >= 0) {
        // The leap takes real seconds. Keep the underlying run in stride
        // throughout both crossfades, including the last frame of landing.
        run.timeScale = gallopPace()
        leaping += dt
        const land = Math.min(1, Math.max(0, (leaping - 1.0) / .5)), lift = Math.min(1, leaping / .15)
        const weight = lift * lift * (3 - 2 * lift) * (1 - land * land * (3 - 2 * land))
        leap.setEffectiveWeight(weight)
        run.setEffectiveWeight(1 - weight)
        if (land === 1) leaping = -1
      }
      mixer.update(dt)
      if (leaping < 0 && gallopPace) { run.timeScale = 1; gallopPace = null }
      group.updateMatrixWorld(true)
      mesh.skeleton.update()
    },
  }
}

// Spread points over the surface: by area, times the density painted in COLOR_0 alpha.
export function samplePoints(mesh, count) {
  const { position, normal, color, skinIndex, skinWeight } = mesh.geometry.attributes
  const index = mesh.geometry.index, bones = mesh.skeleton.bones
  const random = randomSource(118), triangles = index.count / 3
  const ladder = new Float64Array(triangles)
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  let total = 0
  for (let t = 0; t < triangles; t++) {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]
    a.fromBufferAttribute(position, ids[0]); b.fromBufferAttribute(position, ids[1]); c.fromBufferAttribute(position, ids[2])
    const area = b.sub(a).cross(c.sub(a)).length() / 2
    ladder[t] = total += area * (color.getW(ids[0]) + color.getW(ids[1]) + color.getW(ids[2])) / 3
  }
  const out = {
    position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 4),
    skinIndex: new Uint16Array(count * 4), skinWeight: new Float32Array(count * 4),
  }
  // Shuffled slots, so drawing fewer points thins the horse evenly.
  const slots = Uint32Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]]
  }
  for (let i = 0; i < count; i++) {
    const at = (slots[i] + random()) / count * total
    let low = 0, high = triangles - 1
    while (low < high) { const middle = (low + high) >> 1; ladder[middle] < at ? low = middle + 1 : high = middle }
    let u = random(), v = random()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const corner = [[index.getX(low * 3), 1 - u - v], [index.getX(low * 3 + 1), u], [index.getX(low * 3 + 2), v]]
    const weights = new Map()
    for (const [id, w] of corner) {
      for (const [name, source] of [['position', position], ['normal', normal]]) {
        out[name][i * 3] += w * source.getX(id); out[name][i * 3 + 1] += w * source.getY(id); out[name][i * 3 + 2] += w * source.getZ(id)
      }
      out.color[i * 4] += w * color.getX(id); out.color[i * 4 + 1] += w * color.getY(id); out.color[i * 4 + 2] += w * color.getZ(id)
      out.color[i * 4 + 3] += w * color.getW(id)
      for (let k = 0; k < 4; k++) {
        const bone = skinIndex.getComponent(id, k)
        weights.set(bone, (weights.get(bone) ?? 0) + w * skinWeight.getComponent(id, k))
      }
    }
    const best = [...weights].sort((x, y) => y[1] - x[1]).slice(0, 4)
    const sum = best.reduce((value, [, w]) => value + w, 0)
    best.forEach(([bone, w], k) => { out.skinIndex[i * 4 + k] = bone; out.skinWeight[i * 4 + k] = w / sum })
    const hair = /mane|tail|forelock|hair/i.test(bones[best[0][0]].name)
    out.color[i * 4 + 3] = hair ? HAIR : out.color[i * 4 + 3] > .6 ? DETAIL : BODY
  }
  return out
}

export function faceAlong(group, tangent, turn = 0) {
  group.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tangent.x, tangent.z) + turn)
}
