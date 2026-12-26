// Film finish: a wide, weak bloom that keeps black black, then a soft shoulder, vignette and fine grain.
import { HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three'

const LEVELS = 6
const screen = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'

export function createFilm(renderer) {
  const target = depthBuffer => new WebGLRenderTarget(2, 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer })
  const frame = target(true), down = Array.from({ length: LEVELS }, () => target(false)), up = Array.from({ length: LEVELS - 1 }, () => target(false))
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new Scene(), quad = new Mesh(new PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  const pass = (uniforms, body) => new ShaderMaterial({
    uniforms, vertexShader: screen, depthTest: false, depthWrite: false,
    fragmentShader: `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel; ${body}`,
  })
  const shrink = pass({ uMap: { value: null }, uTexel: { value: new Vector2() } }, `
    vec3 t(float x, float y) { return min(texture2D(uMap, vUv + uTexel * vec2(x, y)).rgb, vec3(12.)); }
    void main() {
      vec3 c = t(0., 0.) * .125 + (t(-2., -2.) + t(2., -2.) + t(-2., 2.) + t(2., 2.)) * .03125
        + (t(0., -2.) + t(-2., 0.) + t(2., 0.) + t(0., 2.)) * .0625 + (t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.)) * .125;
      gl_FragColor = vec4(c, 1.);
    }`)
  const grow = pass({ uMap: { value: null }, uTexel: { value: new Vector2() }, uSame: { value: null } }, `
    uniform sampler2D uSame;
    vec3 t(float x, float y) { return texture2D(uMap, vUv + uTexel * vec2(x, y)).rgb; }
    void main() {
      vec3 c = t(0., 0.) * .25 + (t(-1., 0.) + t(1., 0.) + t(0., -1.) + t(0., 1.)) * .125 + (t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.)) * .0625;
      gl_FragColor = vec4(mix(texture2D(uSame, vUv).rgb, c, .62), 1.);
    }`)
  const finish = pass({ uMap: { value: frame.texture }, uTexel: { value: new Vector2() }, uBloom: { value: up[0].texture }, uTime: { value: 0 }, uAspect: { value: 1 }, uFade: { value: 1 }, uGrain: { value: 1 } }, `
    uniform sampler2D uBloom; uniform float uTime, uAspect, uFade, uGrain;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb + texture2D(uBloom, vUv).rgb * .42;
      vec2 q = (vUv - .5) * vec2(min(uAspect, 1.9) / 1.78, 1.);
      c *= mix(1., .52, smoothstep(.16, .62, dot(q, q) * 1.5));
      // Shoulder on the brightest channel, so highlights keep their hue before they turn white.
      c *= uFade;
      float peak = max(max(c.r, c.g), max(c.b, 1e-5)), mapped = 1. - exp(-peak * 1.6);
      c = mix(c * mapped / peak, vec3(mapped), smoothstep(.72, 1., mapped) * .45);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      float grain = hash(gl_FragCoord.xy + fract(uTime) * 517.) + hash(gl_FragCoord.xy + fract(uTime) * 517. + 71.) - 1.;
      gl_FragColor = vec4(c + grain * (1. / 255. + .006 * (1. - c.g)) * uFade * uGrain, 1.);
    }`)
  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(scene, camera) }
  return {
    fade: finish.uniforms.uFade, grain: finish.uniforms.uGrain,       // without grain black is black
    get height() { return frame.height },
    samples(count) { if (frame.samples !== count) { frame.samples = count; frame.dispose() } },   // smooth edges for the dark bodies in act 3
    resize(width, height) {
      frame.setSize(width, height)
      down.forEach((level, i) => level.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))))
      up.forEach((level, i) => level.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))))
      finish.uniforms.uAspect.value = width / height
    },
    render(world, view, time) {
      renderer.setRenderTarget(frame)
      renderer.render(world, view)
      let source = frame
      for (const level of down) {
        shrink.uniforms.uMap.value = source.texture
        shrink.uniforms.uTexel.value.set(1 / source.width, 1 / source.height)
        draw(shrink, level)
        source = level
      }
      for (let i = LEVELS - 2; i >= 0; i--) {
        grow.uniforms.uMap.value = source.texture
        grow.uniforms.uTexel.value.set(1 / source.width, 1 / source.height)
        grow.uniforms.uSame.value = down[i].texture
        draw(grow, up[i])
        source = up[i]
      }
      finish.uniforms.uTime.value = time
      draw(finish, null)
    },
  }
}
