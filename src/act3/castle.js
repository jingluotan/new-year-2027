// The castle: dots of light on a dark body. Its light was calculated once (models/castle_solid.py) and comes with the corners.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { fetchFile } from '../fetch.js'
import { DOT, FLIGHT, breathe, seeds, spread } from './gather.js'
import { BURSTS, NOISE } from './glsl.js'
import { CUE, GATHER, TIER, smooth } from './timeline.js'

const TIERS = TIER.length, STONE = 0, TILE = 2, GOLD = 3, PANE = 4       // of the materials: stone, wood, tiles, gilding, windows, lantern silk

export async function loadCastle(url, light, dots, count) {
  MeshoptDecoder.useWorkers?.(2)
  const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync((await fetchFile(url)).buffer, '')
  const uniforms = { ...light, uRes: dots.uRes, uWhen: { value: TIER }, uPower: { value: 1 }, uDot: { value: 2.3 }, uGain: { value: 1.5 } }
  const bodies = [], parts = []
  model.scene.updateMatrixWorld(true)
  model.scene.traverse(mesh => { if (mesh.isMesh) parts.push(mesh) })
  // How densely each material is covered, seen from the lake.
  const DENSE = [.42, 1.5, .46, 3.4, 1.8, 2.3]
  const jobs = []
  for (const mesh of parts) {
    const { index, attributes: { position, color } } = mesh.geometry, tier = Number(mesh.name.match(/\d/)[0]), n = position.count
    const at = new Float32Array(n * 3), lit = new Float32Array(n * 3), kinds = new Uint8Array(n), v = new Vector3()
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(at, i * 3)
      kinds[i] = Math.floor(color.getW(i) * 255 / 32)
      for (let k = 0; k < 3; k++) lit[i * 3 + k] = color.getComponent(i, k) ** 2 * 3
      if (tier && kinds[i] === STONE) {
        // Towers of cool, violet-blue stone; only where a lamp shines on them they stay warm.
        const o = i * 3, bright = lit[o] * .5 + lit[o + 1] * .4 + lit[o + 2] * .1, warm = .55 * smooth(.10, .55, bright)
        for (let k = 0; k < 3; k++) lit[o + k] = lit[o + k] * warm + (1 - warm) * [.50, .52, 1.12][k] * bright
      }
      if (!(i & 1023)) await breathe()
    }
    jobs.push({ tier, at, lit, kinds, index })
  }
  const weigh = ({ tier, kinds }) => (a, b, c, nx, ny, nz) => DENSE[kinds[a]] * (nz > -.05 || ny > .5 ? Math.max(.10, nz, .35 * ny) : .02) * (tier === 0 && kinds[a] === STONE ? (ny > .5 ? .5 : 1.7) : 1)
  // Every part gets dots by its covered area.
  let sum = 0
  for (const job of jobs) {
    const { index, at } = job, w = weigh(job), a = new Vector3(), b = new Vector3(), c = new Vector3()
    job.size = 0
    for (let t = 0; t < index.count; t += 3) {
      const i = index.getX(t), j = index.getX(t + 1), k = index.getX(t + 2)
      a.fromArray(at, i * 3); b.fromArray(at, j * 3).sub(a); c.fromArray(at, k * 3).sub(a); b.cross(c)
      const long = b.length() || 1e-12
      job.size += long / 2 * w(i, j, k, b.x / long, b.y / long, b.z / long)
      if (!(t & 1023)) await breathe()
    }
    sum += job.size
  }
  const clouds = []
  for (const job of jobs) {
    const { tier, at, lit, kinds, index } = job, n = Math.max(400, Math.round(count * job.size / sum))
    const cloud = await spread({ position: new BufferAttribute(at, 3), index, count: n, weight: weigh(job) })
    const paint = new Float32Array(n * 3), sort = new Float32Array(n), seed = seeds(n, 17 + clouds.length)
    for (let i = 0; i < n; i++) {
      const kind = kinds[cloud.corner[i * 3]], x = cloud.position[i * 3], z = cloud.position[i * 3 + 2], c = [0, 0, 0]
      let y = cloud.position[i * 3 + 1]
      for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) c[j] += cloud.share[i * 3 + k] * lit[cloud.corner[i * 3 + k] * 3 + j]
      if (tier === 0 && kind === STONE) {
        // Steps: most dots sit on the edge of a tread, in clear silver rows; warm light near the door and the two lamps.
        const front = Math.abs(cloud.normal[i * 3 + 1]) < .5, edge = front && seed[i] < .80
        if (edge) y = cloud.position[i * 3 + 1] = Math.min(4, Math.ceil(y / .4 + .02) * .4 - .02 - .05 * seed[i])
        const warm = .95 * Math.exp(-x * x / 60) * Math.exp(-Math.max(0, 4.2 - y) * .55) + .8 * Math.exp(-((Math.abs(x) - 13.6) ** 2 + (y - 1) ** 2) / 5), k = edge ? 3.2 : .5
        for (let j = 0; j < 3; j++) c[j] = c[j] * k + [.40, .37, .33][j] * [1, .52, .2][j] * warm * .5 * k + [.050, .085, .135][j] * (edge ? 1 : .16)
      } else if (tier === 1 && kind === STONE && Math.abs(x) < 5.02 && z > 11.35 && z < 15.35) {
        // The inner stairs, 12 steps between the ramps: the same lines, a little warmer; every second one leads.
        const step = Math.min(11, Math.max(0, Math.round((15.2 - z) / 3.8 * 12 - .1))), edge = seed[i] < .86, lead = step % 2 ? 1 : .42, near = .75 + .5 * Math.exp(-x * x / 9)
        if (edge) { cloud.position[i * 3 + 1] = 4 + 2.9 * (step + 1) / 12 - .01 - .03 * seed[i]; cloud.position[i * 3 + 2] = 15.2 - 3.8 * step / 12 + .08; cloud.normal.set([0, 0, 1], i * 3) }
        for (let j = 0; j < 3; j++) c[j] = c[j] * .5 + [.185, .130, .088][j] * near * (edge ? lead : .10)
      } else if (kind === TILE) for (let j = 0; j < 3; j++) c[j] = c[j] * 1.8 + [.010, .022, .040][j]
      else if (kind === GOLD) for (let j = 0; j < 3; j++) c[j] = c[j] * 1.5 + [.16, .10, .04][j]
      paint.set(c, i * 3)
      sort[i] = tier === 0 ? (kind === GOLD ? GOLD : 9) : kind
      if (!(i & 511)) await breathe()
    }
    const geometry = new BufferGeometry()
    for (const [name, data, size] of [['position', cloud.position, 3], ['aNormal', cloud.normal, 3], ['aColour', paint, 3], ['aGrain', cloud.grain, 1], ['aSort', sort, 1], ['aSeed', seed, 1]]) geometry.setAttribute(name, new BufferAttribute(data, size))
    const points = new Points(geometry, new ShaderMaterial({
      glslVersion: '300 es', uniforms: { ...uniforms, uTier: { value: tier } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `
        in vec3 aNormal, aColour; in float aGrain, aSeed, aSort; out vec3 vColour;
        uniform float uTime, uRes, uFine, uDot, uPower, uGain, uWhen[${TIERS}]; uniform int uTier;
        ${FLIGHT}${BURSTS}
        void main() {
          float when = uWhen[uTier], u = flight(when, ${GATHER.toFixed(2)}, aSeed);
          vec3 p = climb(position, u, aSeed, 1.), v = normalize(cameraPosition - position), shine, sky = bursts(position, aNormal, v, 24., shine);
          vec4 view = viewMatrix * vec4(p, 1.);
          float px = projectionMatrix[1][1] * uRes * .5 / -view.z, dot_ = max(1.6, uDot * uRes * uFine / 1440.);
          float share = min(5., carry(aGrain * max(abs(dot(aNormal, v)), .10), px, dot_));
          vec3 c = aColour * uPower + (aColour * 1.2 + .02) * sky * .5 + shine * .03;
          // A soft gleam climbs the gilded eaves from the lowest roof to the star, then rests a while. Its front bends upwards in the middle.
          float climbs = max(uTime - ${(CUE.lamps + .6).toFixed(2)}, 0.), y = mod(climbs, 18.) * 3.6 - 4., off = p.y - y + abs(p.x) * .10, gleam = exp(-off * off / (off < 0. ? 26. : 5.)) * step(.001, climbs);
          if (aSort == ${GOLD}.) c *= 1. + 3.2 * gleam;
          else if (aSort == ${TILE}.) c += vec3(.085, .046, .014) * gleam;
          // Rooms with a lamp inside: every window breathes for itself, hardly to be noticed.
          else if (aSort == ${PANE}.) { float room = own(floor(position.x / 1.7) * 3.1 + floor(position.y / 2.6) * 17.3); c *= 1.32 + .15 * sin(uTime * (.45 + .5 * room) + room * 40.); }
          // Warm light on the edges of the cool towers.
          else if (aSort == ${STONE}.) { float rim = pow(1. - min(1., abs(dot(aNormal, v))), 3.); c += vec3(1., .50, .17) * .30 * rim * uPower; }
          vColour = glow(deep(c * uGain, share, 1.1), u, aSeed, when, .20);
          view.z += .035 + 9. * (1. - still(u));      // on its way no dot hides behind the tier it belongs to
          gl_Position = projectionMatrix * view; gl_PointSize = dot_;
          if (u <= 0.) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: DOT,
    }))
    points.frustumCulled = false
    points.renderOrder = 4
    points.userData.first = TIER[tier] - GATHER - .1
    clouds.push(points)
    // The dark body: it hides what is behind and holds a trace of the colour between the dots.
    const solid = new BufferGeometry()
    solid.setAttribute('position', new BufferAttribute(at, 3)); solid.setAttribute('aColour', new BufferAttribute(lit, 3)); solid.setIndex(index)
    const body = new Mesh(solid, new ShaderMaterial({
      glslVersion: '300 es', uniforms: { ...uniforms, uTier: { value: tier } },
      vertexShader: 'in vec3 aColour; out vec3 vAt; centroid out vec3 vColour; void main() { vAt = position; vColour = aColour; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `in vec3 vAt; centroid in vec3 vColour; out vec4 outColor; uniform float uTime, uPower, uWhen[${TIERS}]; uniform int uTier; ${NOISE}
        void main() {
          float since = (uTime - uWhen[uTier] + .42) / .5;
          if (since < 1. && hash2(gl_FragCoord.xy) > since) discard;
          outColor = vec4(vec3(.0016, .0020, .0046) + max(vColour, 0.) * .07 * uPower * smoothstep(.3, 1.6, since), 1.);
        }`,
    }))
    body.frustumCulled = false
    body.userData.first = TIER[tier] - .5
    bodies.push(body)
  }
  return {
    objects: [...bodies, ...clouds], bodies, clouds, uniforms,
    update(t) { for (const object of [...bodies, ...clouds]) object.visible = t > object.userData.first },
  }
}
