// The sheep. Its particles rush in from outside the picture and find their place.
import { AdditiveBlending, AnimationMixer, BufferAttribute, BufferGeometry, Group, LoopOnce, LoopRepeat, MeshBasicMaterial, Points, ShaderMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { fetchFile } from '../fetch.js'
import { SKIN } from '../hero.js'
import { randomSource } from '../random.js'
import { breathe } from './gather.js'
import { CUE } from './timeline.js'

const TALL = 1.4

// Point i sits at (i + 1/2) / count of area x density, placed in its triangle by the R2 sequence: curls become ordered rows of dots.
async function sample(mesh, count) {
  const { position: p, normal, color, skinIndex, skinWeight } = mesh.geometry.attributes, index = mesh.geometry.index, ladder = new Float64Array(index.count / 3)
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), random = randomSource(7)
  let total = 0
  for (let t = 0; t < ladder.length; t++) {
    const i = index.getX(t * 3), j = index.getX(t * 3 + 1), k = index.getX(t * 3 + 2)
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, j).sub(a); c.fromBufferAttribute(p, k).sub(a)
    ladder[t] = total += b.cross(c).length() * (color.getW(i) + color.getW(j) + color.getW(k)) / 6
    if (!(t & 1023)) await breathe()
  }
  const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), aColor: new Float32Array(count * 3), aBone: new Uint16Array(count * 4), skinWeight: new Float32Array(count * 4), aSeed: new Float32Array(count * 4) }
  for (let n = 0, t = 0; n < count; n++) {
    const want = (n + .5) / count * total
    while (t < ladder.length - 1 && ladder[t] < want) t++
    const at = n * 48271 % count,                      // mixed places, so that drawing fewer points thins it evenly
      s = Math.sqrt(n * .7548776662466927 % 1), r = n * .5698402909980532 % 1, w = [1 - s, s * (1 - r), s * r], ids = [0, 1, 2].map(k => index.getX(t * 3 + k))
    for (let k = 0; k < 3; k++) {
      const q = ids[k]
      for (const [to, from] of [[out.position, p], [out.normal, normal], [out.aColor, color]]) { to[at * 3] += w[k] * from.getX(q); to[at * 3 + 1] += w[k] * from.getY(q); to[at * 3 + 2] += w[k] * from.getZ(q) }
    }
    const q = ids[w.indexOf(Math.max(...w))]
    for (let k = 0; k < 4; k++) { out.aBone[at * 4 + k] = skinIndex.getComponent(q, k); out.skinWeight[at * 4 + k] = skinWeight.getComponent(q, k); out.aSeed[at * 4 + k] = random() }
    if (!(n & 511)) await breathe()
  }
  return out
}

export async function createSheep(url, { uRes, uTime, uMirrored }, count) {
  const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync((await fetchFile(url)).buffer, ''), group = new Group(), mixer = new AnimationMixer(model.scene)
  let mesh
  model.scene.updateMatrixWorld(true)
  model.scene.traverse(object => { if (object.isSkinnedMesh) mesh ??= object })
  // Never seen: it only hides the points on the far side of the wool.
  mesh.material = new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 })
  mesh.frustumCulled = false
  mesh.renderOrder = -3                                // before the water, so that its eyes stay dark
  mesh.skeleton.computeBoneTexture()
  group.add(model.scene)
  const geometry = new BufferGeometry(), data = await sample(mesh, count)
  for (const name in data) geometry.setAttribute(name, new BufferAttribute(data[name], data[name].length / count))
  geometry.attributes.aBone.gpuType = 1013             // IntType: read the bone numbers as integers
  const uniforms = { uRes, uTime, uMirrored, uBones: { value: mesh.skeleton.boneTexture }, uBind: { value: mesh.bindMatrix }, uEnergy: { value: 1 / count }, uLit: { value: 1 }, uFeet: { value: group.position } }
  const points = new Points(geometry, new ShaderMaterial({
    glslVersion: '300 es', uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `in vec3 aColor; in vec4 aSeed; uniform float uRes, uEnergy, uLit, uTime, uMirrored; uniform vec3 uFeet; out vec3 vColor; out float vFoot; ${SKIN}
      void main() {
        mat4 m = skinned(); vec4 w = m * vec4(position, 1.); vec3 n = normalize(mat3(m) * normal);
        // Each particle comes from its own place outside the picture, on a wide curve, and slows down as it lands.
        float u = clamp((uTime - ${CUE.form.toFixed(2)} - aSeed.x * .75) / (${(CUE.formed - CUE.form - .75).toFixed(2)} * (.72 + .28 * aSeed.y)), 0., 1.), e = 1. - pow(max(1. - u, 0.), 3.2), open = 1. - e;
        float a = aSeed.z * 6.2832, turn = a + open * 1.7;
        vec3 far = vec3(cos(turn) * (4.6 + 2.6 * aSeed.w), sin(turn) * (2.6 + 1.6 * aSeed.y), -3. + 6.4 * aSeed.w);
        w.xyz = mix(w.xyz, uFeet + vec3(0., .8, 0.) + far, open) + vec3(cos(turn * 3.), sin(turn * 2.), 0.) * .35 * open * e;
        w.y = max(w.y < 0. ? -w.y * (.4 + .9 * aSeed.x) * open : w.y, .01);      // none below the water, and no carpet of dust on it
        vec4 view = viewMatrix * w; float face = dot(n, normalize(cameraPosition - w.xyz)), landed = smoothstep(.80, 1., u);
        float light = mix(1., clamp(face / .25 + .6, 0., 1.) * (.8 + .15 * pow(clamp(1. - abs(face), 0., 1.), 3.)), landed);
        float tall = ${TALL} * uRes * projectionMatrix[1][1] * .5 / -view.z, dot_ = max(1.5, 2.1 * uRes / 1440. * mix(1., 1.35, smoothstep(300., 620., tall / uRes * 1440.)));
        // The same light, whatever the number of dots and the distance.
        light *= uEnergy * tall * tall / (.30 * dot_ * dot_) * (.72 + .56 * aSeed.y) * uLit;
        light = mix(min(light, 1.) * 1.1 + .16 + 1.6 * pow(aSeed.w, 9.), light, landed) * smoothstep(0., .08, u);
        view.z += .03; gl_Position = projectionMatrix * view; gl_PointSize = dot_ * 2.2; vFoot = landed;
        vColor = light < .0005 ? vec3(0.) : mix(mix(vec3(1., .56, .18), vec3(1., .80, .48), aSeed.w), aColor, landed) * light;
        if (uMirrored > 1.) vColor *= vec3(1.5, .92, .46);        // the water swallows the blue: a warm picture below its feet
      }`,
    fragmentShader: `in vec3 vColor; in float vFoot; out vec4 outColor;
      void main() { float r = length(gl_PointCoord - .5) * 2., q = r * 2.2; outColor = vec4(vColor * (exp(-q * q * 2.6) + vFoot * .10 * exp(-r * r * 2.6)) * smoothstep(1., .8, r), 1.); }`,
  }))
  points.frustumCulled = false
  points.renderOrder = 5
  let now = null
  return {
    group, points, mesh, objects: [group, points], uniforms,
    get clip() { return now?.getClip().name },
    play(name, { once = false, blend = .16 } = {}) {
      const action = mixer.clipAction(model.animations.find(clip => clip.name === name))
      if (now === action && !once) return
      const before = now
      action.reset().setLoop(once ? LoopOnce : LoopRepeat); action.clampWhenFinished = true
      action.setEffectiveWeight(1).play()
      if (before && before !== action) before.crossFadeTo(action, blend)
      now = action
    },
    update(dt, t) { mesh.visible = t > CUE.formed - .35; mixer.update(dt); group.updateMatrixWorld(true); mesh.skeleton.update() },
  }
}
