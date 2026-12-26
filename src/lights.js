// Each memory wakes in the sky and stays there until the arrow is clicked.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { FLIGHT } from './act2.js'
import { WAKE } from './timeline.js'
import { randomSource } from './random.js'
import { DISC, LENS } from './shared.glsl.js'
import { ORBIT } from './tunnel.js'

// `sink`: where the vortex takes them.
const EACH = 150

// `items`: { blank } in order of appearance.
export function createLights(items, lens, sink) {
  const count = items.length * EACH, random = randomSource(612)
  const seed = Float32Array.from({ length: count * 4 }, random), which = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) which.set([Math.floor(i / EACH), i % EACH], i * 2)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 4))
  geometry.setAttribute('aWhich', new BufferAttribute(which, 2))
  const homes = items.map(() => new Vector3())
  const uniforms = {
    ...lens, ...sink, uLeft: { value: items.map(() => -1) }, uHome: { value: homes.map(p => p.clone()) },
    uAge: { value: items.map(() => -1) }, uHover: { value: items.map(() => 0) }, uBlank: { value: items.map(item => item.blank ? 1 : 0) },
  }
  const points = new Points(geometry, new ShaderMaterial({
    glslVersion: '300 es', uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `
      #define N ${items.length}
      in vec4 aSeed; in vec2 aWhich;
      uniform vec3 uHome[N];
      uniform float uAge[N], uHover[N], uBlank[N], uLeft[N], uTime;
      out vec3 vColor; out float vCore;
      ${LENS}${ORBIT}
      float gone(int i, float late) { return clamp((uLeft[i] - late) / ${FLIGHT}, 0., 1.); }
      vec3 leave(int i, vec3 p, float late) {
        float age = uLeft[i] - late;
        return age > 0. ? orbit(p, mod(float(i), 5.), age, -late * mix(.95, .35, uCalm), 1.) : p;
      }
      void main() {
        int i = int(aWhich.x);
        float age = uAge[i], blank = min(1., uBlank[i]), light = 0., world = .01;
        float lit = smoothstep(0., ${WAKE}, age), hover = uHover[i], breathe = .92 + .08 * sin(uTime * 1.1 + float(i) * 1.7);
        vec3 p = leave(i, uHome[i], 0.), color = mix(vec3(1., .74, .44), vec3(.58, .74, 1.), blank);
        vCore = 0.;
        if (aWhich.y < .5) {               // the light itself
          vCore = 1.;
          // Ease up to one soft crest, then settle into the ordinary breathing rhythm.
          float glow = lit * (1. - smoothstep(${WAKE}, 1.35, age)) * (1. - uCalm);
          world = mix(.92, .24, blank) * (.38 + .62 * lit + .05 * glow) * (1. + .25 * hover) * breathe;
          light = (lit * lit + .14 * glow) * mix(1., .55, blank) * smoothstep(1., .8, gone(i, 0.));
        } else if (aSeed.w < .45) {        // reserved for the flight into the vortex
          if (uLeft[i] <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float behind = .5 * aSeed.x;
          p = leave(i, uHome[i], behind) + (aSeed.yzx - .5) * .5 * aSeed.x;
          light = 1.1 * (1. - aSeed.x) * smoothstep(0., .1, gone(i, behind)) * smoothstep(1., .85, gone(i, behind));
          world = .022;
        } else {                           // a thin shell of dust that stays
          float a = aSeed.x * 6.2832 + uTime * (.12 + .25 * aSeed.z), h = (aSeed.y - .5) * 2.;
          float r = mix(.135, .042, blank) * (1. + 1.1 * aSeed.z * aSeed.z) * (1. + .5 * hover);
          p += r * vec3(cos(a) * sqrt(1. - h * h), h, sin(a) * sqrt(1. - h * h));
          light = lit * lit * (.45 + .4 * hover) * (.6 + .4 * sin(uTime * 2. + aSeed.z * 50.));
          world = mix(.0105, .005, blank);
          light *= smoothstep(1., .8, gone(i, 0.));
        }
        if (uLeft[i] > 0.) {
          color = mix(color, gild(.87), smoothstep(.25, 1.75, uLeft[i]));
          if (vCore > .5) {
            float fly = smoothstep(0., .85, uLeft[i]);
            world = mix(world, mix(1.65, 1.05, blank), fly);
            light *= 1. + 1.8 * fly;
          } else if (aSeed.w < .45) {
            light *= mix(1., smoothstep(.68, 1.32, uLeft[i] - .5 * aSeed.x), uRim);
          }
        }
        if (uBlank[i] > 1.5) light = 0.;   // no room for it in this window
        vec4 view = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        // The core keeps its shape; only its dust follows the lens.
        if (vCore > .5) gl_PointSize = clamp(world * uScale / -view.z, 9. * uPixel, 260. * uPixel);
        else gl_PointSize = lens(view, world, light);
        vColor = color * light * mix(1.15, .62, smoothstep(8., 36., -view.z));
      }`,
    fragmentShader: `in vec3 vColor; in float vCore; out vec4 color; ${DISC}
      void main() {
        if (vCore < .5) { color = vec4(vColor * disc() * 1.6, 1.); return; }
        float r = length(gl_PointCoord - .5) * 2.;
        float heart = exp(-r * r * 210.) * 5., body = exp(-r * r * 58.) * .55, halo = exp(-r * 5.6) * .075;
        color = vec4((mix(vColor, vec3(1.) * max(vColor.r, vColor.b), .55) * heart + vColor * (body + halo)) * smoothstep(1., .55, r), 1.);
      }`,
  }))
  points.frustumCulled = false
  points.renderOrder = 4
  return { objects: [points], uniforms, homes }
}
