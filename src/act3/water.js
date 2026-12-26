// The lake: dark, calm water. The scene is drawn once more from below the surface and seen again through small waves.
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget } from 'three'
import { NOISE } from './glsl.js'

const LAMPS = 22

export function createWater(light, feet) {
  const target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, samples: 4 })
  const mirror = new PerspectiveCamera()
  const uniforms = {
    ...light, uMirror: { value: target.texture }, uSize: { value: new Vector2() }, uTan: { value: new Vector2() }, uShiftY: { value: 0 },
    uLamps: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, uLampLit: { value: 1 }, uRipple: { value: 1 },
    uFeet: { value: new Vector4(feet[0], feet[2], 1, 1.8) }, uRing: { value: 1 }, uRace: { value: -1 }, uDawn: { value: 1 }, uTitle: { value: 0 }, uHeight: { value: 1.6 }, uQuiet: { value: new Vector4(1280, 1290, 680, 200) },
  }
  const mesh = new Mesh(new PlaneGeometry(900, 520), new ShaderMaterial({
    glslVersion: '300 es', uniforms,
    vertexShader: 'out vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      in vec3 vAt; out vec4 outColor;
      uniform sampler2D uMirror; uniform vec2 uSize, uTan; uniform float uTime, uLampLit, uRipple, uRing, uRace, uTitle, uDawn;
      uniform vec4 uLamps[${LAMPS}], uFeet, uQuiet, uPlace;
      ${NOISE}
      // Height of the small waves; the slope is what bends the picture.
      // Every size of wave runs in its own direction, or their cells would show as upright blocks.
      const mat2 A = mat2(.82, .57, -.57, .82), B = mat2(.34, .94, -.94, .34), C = mat2(.64, -.77, .77, .64);
      float waves(vec2 p) { p.x *= .72; return noise2(A * p * .80 + uTime * vec2(.10, .16)) * .60 + noise2(B * p * 1.9 - uTime * vec2(.17, .12)) * .24 + noise2(C * p * 4.8 + uTime * vec2(.21, -.3)) * .075; }
      void main() {
        vec3 eye = cameraPosition - vAt; float d = length(eye), graze = eye.y / d;
        vec2 uv = gl_FragCoord.xy / uSize;
        float step_ = max(.05, d * .004), h = waves(vAt.xz);
        vec2 slope = vec2(waves(vAt.xz + vec2(step_, 0.)) - h, waves(vAt.xz + vec2(0., step_)) - h) / step_;
        float seen = 1. / (1. + d * .020);                    // far waves are smaller than a pixel: they blur instead
        slope *= .040 * uRipple * seen * smoothstep(-6., 34., d);
        // Rings that run out from the feet of the sheep.
        float r = length((vAt.xz - uFeet.xy)); vec2 out_ = (vAt.xz - uFeet.xy) / max(r, .01);
        slope += out_ * .012 * sin(r * 9. - uTime * 2.2) * exp(-r * .8) * uRing;
        float close = smoothstep(26., 5., d);                 // towards us: wider waves, softer picture, less light
        vec2 bend = vec2(slope.x * mix(.16, .55, close), slope.y) * uTan;
        vec2 at = vec2(uv.x, 1. - uv.y);
        float far = smoothstep(13., 36., d), spread = .0014 + .0042 * (1. - seen) + .016 * smoothstep(34., 9., d) - .0016 * far, dither = hash2(gl_FragCoord.xy + fract(uTime) * 61.) - .5, side = hash2(gl_FragCoord.yx + 7. + fract(uTime) * 37.) - .5;
        vec3 c = vec3(0.);
        for (int i = 0; i < 8; i++) {
          float k = (float(i) + .5 + dither) / 4. - 1.;
          c += textureLod(uMirror, at + bend + vec2(k * .0011 * sin(float(i) * 2.4) + close * .020 * (fract(float(i) * .618 + side) - .5), sign(k) * k * k * spread * 2.2), mix(.5, 1.2, smoothstep(80., 40., d)) + 1.6 * close).rgb;
        }
        c /= 8.;
        float fresnel = .03 + .97 * pow(clamp(1. - graze, 0., 1.), 5.);
        // Long reflections would fill the foreground; calm deep water swallows them towards us.
        float keep = fresnel * mix(.0, 1.18, smoothstep(3.5, 62., d + 4.)) * smoothstep(4., 15., d);
        // Near the castle the water holds its gold; the blue of the steps steps back.
        float warm = smoothstep(-.05, .40, (c.r - c.b) / (c.r + c.b + .004));
        c = mix(c, dot(c, vec3(.5, .45, .05)) * vec3(1.75, 1.08, .34), .5 * warm * far);
        c *= mix(vec3(.80, .86, 1.), mix(vec3(.72, .72, .74), vec3(2.3, 2.1, 1.3), warm), far);
        vec3 col = c * keep;
        col += vec3(.0005, .0009, .0025) * (.5 + 1.2 * fresnel) * uDawn;
        // Light of the lamps on the water around them.
        for (int i = 0; i < ${LAMPS}; i++) {
          vec2 q = vAt.xz - uLamps[i].xy; float s = dot(q, q);
          if (s < 9.) col += vec3(1., .36, .12) * (.105 * exp(-s * 3.4) + .024 * exp(-s * .8)) * (.7 + 60. * max(0., slope.y)) * smoothstep(-.1, .5, uTime - uLamps[i].z);
        }
        // Two fine gold rings under the sheep.
        for (int i = 0; i < 2; i++) {
          float R = i == 0 ? uFeet.z : uFeet.w, w = max(.010, d * .00055 / max(graze, .06) * abs(vAt.z - uFeet.y) / max(r, .01) + d * .0004), off = r - R - slope.x;
          col += vec3(1., .62, .20) * exp(-off * off / (w * w)) * (i == 0 ? .95 : .42) * uRing;
          col += vec3(1., .50, .14) * exp(-off * off / .012) * .035 * uRing;
        }
        // The ring that races out when the arms go up: it draws a line of gold and leaves the waves glittering.
        if (uRace > 0.) {
          float off = r - uRace - slope.x * 6., w = .10 + uRace * .010 + d * .0035, fade = exp(-uRace / 85.);
          col += vec3(1., .66, .25) * (1.5 * exp(-off * off / (w * w)) + .16 * exp(-abs(off) / (1.4 + uRace * .10)) * step(off, 0.) * (.4 + 40. * abs(slope.y))) * fade;
        }
        // Behind the title the water lies quiet and dark.
        vec2 s = uv * 2. - 1., g = vec2((s.x / uPlace.x + 1.) * 1280., uPlace.w - (s.y - uPlace.z) / uPlace.y * 720.) - uQuiet.xy; g /= uQuiet.zw;
        col *= 1. - .82 * uTitle * exp(-pow(dot(g, g) + 1e-6, 1.6));
        outColor = vec4(col, 1.);
      }`,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, 0, -100)
  mesh.renderOrder = -2
  mesh.frustumCulled = false
  return {
    objects: [mesh], uniforms, target,
    set(stage) { uniforms.uLamps.value.forEach((v, i) => { const lamp = stage.lotus[i]; lamp ? v.set(lamp.at[0], lamp.at[2], lamp.when, 1) : v.set(0, 900, 1e6, 0) }); uniforms.uQuiet.value.set(...stage.quiet) },
    resize(width, height, share = .5) { uniforms.uSize.value.set(width, height); target.setSize(Math.round(width * share), Math.round(height * share)) },
    // The mirrored camera: below the water, picture upside down.
    reflect(renderer, scene, camera, uHeight) {
      const { x, y, z, w } = camera.quaternion, full = uHeight.value
      mirror.position.set(camera.position.x, -camera.position.y, camera.position.z)
      mirror.quaternion.set(-x, y, -z, w)
      mirror.near = camera.near; mirror.far = camera.far
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.projectionMatrix.elements[9] *= -1
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
      mirror.updateMatrixWorld()
      uniforms.uTan.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5])
      mesh.visible = false
      uHeight.value = target.height
      light.uMirrored.value = 5
      renderer.setRenderTarget(target)
      renderer.render(scene, mirror)
      uHeight.value = full
      light.uMirrored.value = 1
      mesh.visible = true
    },
  }
}
