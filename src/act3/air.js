// The air around the castle: a thin golden mist on the water at its foot, and a few slow gold sparks that rise in front of the dark sky.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial } from 'three'
import { randomSource } from '../random.js'
import { DOT } from './gather.js'
import { NOISE } from './glsl.js'

const SPARKS = 46, WIDE = 150, HIGH = 7

// `keep`: the uniforms of the fireworks that say where the words stand.
export function createAir(light, uRes, keep) {
  const uniforms = { uTime: light.uTime, uRes, uFine: light.uFine, uKeepOut: keep.uKeepOut, uKeep: keep.uKeep, uAwake: { value: 0 }, uHaze: { value: 0 } }
  const mist = new Mesh(new PlaneGeometry(WIDE, HIGH), new ShaderMaterial({
    glslVersion: '300 es', uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'out vec2 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.); vAt = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `in vec2 vAt; out vec4 outColor; uniform float uTime, uAwake, uHaze; ${NOISE}
      void main() {
        float veil = noise2(vec2(vAt.x * .085 + uTime * .045, vAt.y * .35)) * .65 + noise2(vec2(vAt.x * .21 - uTime * .06, vAt.y * .8 - uTime * .03)) * .35;
        float top = mix(.7, 3.0, veil), y = vAt.y / top, x = vAt.x / 52.;
        outColor = vec4(vec3(1., .56, .20) * .052 * uAwake * exp(-y * y * 1.5) * smoothstep(${HIGH.toFixed(1)}, 4., vAt.y) * exp(-x * x * x * x) * (.35 + 1.1 * veil), 1.);
        // Before the castle stands: a cool haze over the line where lake and sky meet.
        float off = (vAt.y - 1.6) / (vAt.y > 1.6 ? 3.2 : 1.1);
        outColor.rgb += vec3(.0026, .0040, .0090) * uHaze * exp(-off * off) * (.7 + .6 * veil) * smoothstep(0., .9, vAt.y);
      }`,
  }))
  mist.position.set(0, HIGH / 2, 33)
  mist.renderOrder = 5
  const random = randomSource(77), seed = new Float32Array(SPARKS * 3).map(() => random())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(seed, 3))
  const sparks = new Points(geometry, new ShaderMaterial({
    glslVersion: '300 es', uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, fragmentShader: DOT,
    vertexShader: `out vec3 vColour; uniform float uTime, uRes, uFine, uKeep, uAwake; uniform vec4 uKeepOut[3]; ${NOISE}
      void main() {
        // Each rises for 26 to 44 seconds, sways a little, and burns out before it reaches the top.
        float slow = 26. + 18. * position.z, turn = uTime / slow + position.y, n = floor(turn), u = fract(turn), h = hash1(position.x * 91. + n * 3.7);
        vec3 p = vec3((h - .5) * 150., 2. + u * (34. + 20. * position.z), -34. - 20. * position.y);
        p.x += 1.6 * sin(uTime * (.16 + .1 * position.z) + position.x * 40.) + .5 * sin(uTime * .5 + position.y * 70.);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        gl_PointSize = max(2.2, (3. + 2.6 * position.z) * uRes * uFine / 1440.);
        vec2 at = vec2(gl_Position.x / gl_Position.w * projectionMatrix[1][1] / projectionMatrix[0][0], gl_Position.y / gl_Position.w) * .5 + vec2(.5 * projectionMatrix[1][1] / projectionMatrix[0][0], .5);
        float free = 1.; for (int i = 0; i < 3; i++) { vec2 q = max(abs(at - uKeepOut[i].xy) - uKeepOut[i].zw, 0.); free *= smoothstep(.015, .06, length(q)); }
        float ember = .65 + .35 * sin(uTime * (1.1 + position.x) + position.y * 50.);
        vColour = vec3(1., .62, .24) * 1.5 * uAwake * ember * smoothstep(0., .12, u) * smoothstep(1., .6, u) * mix(1., free, uKeep);
      }`,
  }))
  sparks.renderOrder = -1
  for (const object of [mist, sparks]) object.frustumCulled = false
  return { objects: [mist, sparks], uniforms }
}
