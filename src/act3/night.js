// The sky of act 3 is the sky of acts 1 and 2: the same stars, the same faint Milky Way. Here it also holds the smoke that every firework leaves glowing.
import { AdditiveBlending, BackSide, CubeCamera, Group, HalfFloatType, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector3, Vector4, WebGLCubeRenderTarget } from 'three'
import { createSky } from '../sky.js'
import { NOISE } from './glsl.js'

export function createNight(light, uRes) {
  const lens = { uTime: light.uTime, uDim: { value: 1 }, uScale: { value: 1 }, uPixel: { value: 1 }, uFocus: { value: 8 }, uAperture: { value: 0 } }
  const sky = createSky(lens, { uSink: { value: new Vector3() }, uAxis: { value: new Vector3(0, 0, -1) } }), group = new Group()
  // Its clouds are worked out once, in the black, and then only looked up: nobody sees them drift, and they were the dearest part of every picture.
  const [clouds, stars] = sky.objects, once = new Scene(), cube = new WebGLCubeRenderTarget(1024, { type: HalfFloatType, depthBuffer: false })
  once.add(clouds)
  const dome = new Mesh(clouds.geometry, new ShaderMaterial({
    glslVersion: '300 es', side: BackSide, depthWrite: false, depthTest: false, uniforms: { uClouds: { value: cube.texture }, uDim: lens.uDim },
    vertexShader: 'out vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: 'in vec3 vAt; out vec4 outColor; uniform samplerCube uClouds; uniform float uDim; void main() { outColor = vec4(texture(uClouds, vAt).rgb * uDim, 1.); }',
  }))
  dome.renderOrder = clouds.renderOrder
  dome.frustumCulled = false
  function bake(renderer) { const dim = lens.uDim.value; lens.uDim.value = 1; new CubeCamera(.1, 300, cube).update(renderer, once); lens.uDim.value = dim }
  group.add(dome, stars)
  group.scale.setScalar(3)                             // behind the castle
  const uniforms = { ...light, uSmoke: { value: Array.from({ length: 4 }, () => new Vector4(0, 60, 20, 0)) }, uWarm: { value: 0 } }
  const mesh = new Mesh(new PlaneGeometry(1600, 2600), new ShaderMaterial({
    glslVersion: '300 es', uniforms, depthWrite: false, transparent: true, blending: AdditiveBlending,
    vertexShader: 'out vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      in vec3 vAt; out vec4 outColor; uniform float uTime, uWarm; uniform vec4 uSmoke[4]; uniform vec3 uBurstLight[4];
      ${NOISE}
      void main() {
        vec2 p = vAt.xy; vec3 c = vec3(.0105, .0052, .0022) * exp(-max(p.y, 0.) / 14.) * exp(-p.x * p.x / 9000.) * uWarm;    // warm air over the lights
        float cloud = -1.;                             // one drifting smoke for all of them, worked out only where one shines
        for (int i = 0; i < 4; i++) {
          if (uBurstLight[i].r + uBurstLight[i].g < .002) continue;
          vec2 q = (p - uSmoke[i].xy) / uSmoke[i].z; float r = dot(q, q);
          if (r > 4.) continue;
          if (cloud < 0.) { vec2 s = p * .022 + vec2(uTime * .02, 0.); cloud = smoothstep(.10, .95, .375 * noise2(s) + .19 * noise2(s * 2.03 + 7.1) + .15 * noise2(s * 3.6 + 3.7) + .11 * noise2(s * 7.2 + 1.9) + .07); }
          c += uBurstLight[i] * uSmoke[i].w * (.30 + .9 * cloud) * exp(-r * 1.6);
        }
        outColor = vec4(c, 1.);
      }`,
  }))
  mesh.position.set(0, 60, -330)
  mesh.renderOrder = -9
  mesh.frustumCulled = false
  return { once, bake, objects: [group, mesh], uniforms, uDim: lens.uDim, follow(camera) { group.position.copy(camera.position); lens.uPixel.value = Math.max(.75, uRes.value / 1080) } }
}
