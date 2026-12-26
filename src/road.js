import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, DataTexture, FloatType, NearestFilter, Points,
  RGBAFormat, ShaderMaterial, Vector3, Vector4,
} from 'three'
import { randomSource } from './random.js'
import { DISC, LENS, PALETTE } from './shared.glsl.js'
import { R, ORBIT } from './tunnel.js'

const v = (...at) => new Vector3(...at)
// From the lower left front into the depth at the upper right. Flat all the way: the points are one smooth curve
// on the screen, projected onto a level, so perspective alone narrows it to a thread.
export const ROAD = {
  horse: v(-2.1, 0, -.95), turn: 5 * Math.PI / 180,   // yaw from the road tangent into the distance
  points: [v(-7.4, 0, 4.6), v(-4.8, 0, 1.8), v(-2.6, 0, -.4), v(-1.1, 0, -2.2), v(1.1, 0, -5.6), v(4.5, 0, -12), v(10.9, 0, -25.2), v(21.4, 0, -47.3), v(28, 0, -61.2)],
}

export function roadPath() {
  const road = ROAD
  const curve = new CatmullRomCurve3(road.points, false, 'centripetal')
  curve.arcLengthDivisions = 1200
  const length = curve.getLength()
  let at = 0, best = Infinity
  for (let i = 0; i <= 1200; i++) {
    const d = curve.getPointAt(i / 1200).distanceTo(road.horse)
    if (d < best) { best = d; at = i / 1200 }
  }
  return { ...road, curve, length, at, tangent: curve.getTangentAt(at).setY(0).normalize() }
}

const vertex = `
  in vec4 aSeed;
  in float aKind;
  uniform highp sampler2D uPath;
  uniform float uTime, uLength, uTravel, uGrow, uHorse, uDim, uPace, uSinkAt, uPull, uArrow, uArrowAt, uArrowLong, uArrowGap, uArrowOver, uFar;
  uniform float uArrowLeft, uArrowArm; uniform vec3 uArrowHome;
  uniform vec4 uHoof[4], uBody; uniform float uDeep;      // where the hooves are and how near to the ground; the middle of the horse and its direction
  out vec3 vColor;
  ${LENS}${PALETTE}${ORBIT}
  float hash(float x) { return fract(sin(x * 78.233) * 43758.5453); }
  void main() {
    // Half of the particles only travel the stretch close to us, where the eye sees detail.
    bool closeUp = aSeed.w < .55;
    float span = closeUp ? 17. : uLength;
    float start = closeUp ? clamp(uHorse * uLength - 8. + 3. * uFar, 0., uLength - span + 200. * uFar) : 0.;
    // The ground runs against the horse, which always heads from left to right.
    float inside = mod(aSeed.x * span - uTravel - start, span);
    float s = start + inside;
    float m = s + uTravel;                       // fixed to the moving ground
    float edge = closeUp ? smoothstep(0., 3., inside) * smoothstep(span, span - 5., inside) : 1.;
    edge *= smoothstep(0., 1.2, s) * (closeUp && uFar > 0. ? 1. : smoothstep(uLength, uLength - 16., s));

    float d = s - uSinkAt, roll = uPull * smoothstep(-13., 7., d);
    float lane, lift, light, world, hue;
    if (aKind < .5) {
      // Woven strands: neighbouring lines of light that cross and part again.
      float strand = floor(aSeed.y * 30.);
      float r = (strand + .5) / 15. - 1.;
      float family = mod(strand, 3.);
      lane = r * 1.05 + .085 * (1. - .8 * roll) * sin(m * (.55 + .13 * family) + strand * .7 + uTime * .2);
      lift = .015 + (.02 + .06 * r * r) * (1. + sin(m * (.8 + .1 * family) + strand * 1.9));
      lane += (aSeed.z - .5) * .018;
      hue = r * .36 + .30 + .045 * sin(m * .35);
      light = .42 + .58 * smoothstep(.1, 1., sin(m * .9 + strand * 2.4) * .5 + .5);
      world = .0125;
    } else {
      // Dust: dense on the ground, thinning to the sides and upwards.
      float g = (aSeed.y + aSeed.z + hash(aSeed.x + 3.)) * 2. / 3. - 1.;
      lane = g * 2.5;
      float up = hash(aSeed.y * 9. + aSeed.z);
      lift = .012 + .9 * pow(up, 11.) + .05 * sin(m * 1.3 + g * 9.) * up;
      hue = g * .5 + .30 + .045 * sin(m * .35);
      float spark = hash(aSeed.z * 7. + aSeed.x);
      light = .16 + .16 * up + (spark > .985 ? 1.3 * (.5 + .5 * sin(uTime * 3. + spark * 900.)) : 0.);
      world = .0095 + (spark > .985 ? .012 : 0.);
    }

    // The arrow: the road's own particles slide together into chevrons that run towards the far end.
    // Sample both the near and full-length stretches. In landscape the arrow is
    // beyond the reach of most of the near particles.
    bool leaves = closeUp ? aSeed.w < .32 : aSeed.w > .66;
    float mark = 0.;
    if (uArrow > 0.) {
      float ahead = s - uArrowAt, off = fract((ahead + abs(lane) * uArrowGap * .62) / uArrowGap - uTime * .42) - .5;
      float inside = smoothstep(0., uArrowGap * .5, ahead) * smoothstep(uArrowLong, uArrowLong - uArrowGap * .4, ahead) * smoothstep(1.22, 1.1, abs(lane)) * uArrow;
      if (!leaves) inside *= 1. - smoothstep(0., .43, uArrowLeft);
      float drawn = smoothstep(.5, .36, abs(off)) * step(hash(aSeed.x * 5.1 + aSeed.z), .74);
      s -= off * uArrowGap * .66 * drawn * inside;
      mark = inside * drawn;
      lift = mix(lift, .02, inside);
      light = mix(light, (.75 + 1.1 * hash(aSeed.z * 11.)) * (1. + .35 * uArrowOver) * (.88 + .12 * sin(uTime * 2.6)), mark) * (1. - .35 * inside * (1. - drawn));
      world = mix(world, .021, mark);
    }

    float x = s / uLength * 511.;
    int cell = int(min(x, 510.));
    vec4 a = texelFetch(uPath, ivec2(cell, 0), 0), b = texelFetch(uPath, ivec2(cell + 1, 0), 0);
    vec3 p = mix(a.xyz, b.xyz, x - float(cell));
    vec3 middle = p;
    vec2 along = normalize(b.xz - a.xz);
    vec3 side = vec3(-along.y, 0., along.x);
    // Wide where it passes us, a thread at the far end: a little more than perspective alone gives.
    float fromNear = min(1., s / uLength), breadth = mix(1.4, .95, smoothstep(.1, .8, fromNear));

    // Hoof beats: a soft pulse runs through the ground under the horse.
    float beat = exp(-abs(s - uHorse * uLength) * 1.1);
    light *= 1. + beat * (.35 + .35 * sin(uTime * 20.94) * uPace);
    lift += beat * uPace * .22 * pow(hash(aSeed.z * 3.3 + aSeed.w), 9.) * (1. + sin(uTime * 7. + aSeed.x * 60.));

    if (roll <= 0.) {
      p += side * lane * breadth;
      p.y += lift * min(1., breadth);
    } else {
      // Towards the tunnel the road curls up at its edges, a gutter, a half pipe, and then its strands are the walls.
      vec3 up = vec3(0., 1., 0.);
      if (d > 0.) { p = tubeAt(d, side, up) - up * ${R.toFixed(2)}; }
      float share = aKind < .5 ? 1. / 1.12 : 1. / 2.5, most = 3.1416 * roll, round_ = mix(breadth / share, ${(Math.PI * R).toFixed(3)}, roll) / most;
      float turn = lane * share * most, wind = smoothstep(0., 18., d) * uPull;
      vec2 off = round_ * vec2(sin(turn), 1. - cos(turn)) + lift * vec2(-sin(turn), cos(turn));
      off.y -= ${R.toFixed(2)};
      float a = wind * TWIST * d, c = cos(a), z = sin(a);
      off = vec2(c * off.x - z * off.y, z * off.x + c * off.y) * (1. + open(d) / ${R.toFixed(2)});
      p += side * off.x + up * (off.y + ${R.toFixed(2)});
      light *= mix(1., 1.35, roll) * (1. - .85 * smoothstep(.9, 2., abs(turn)) * smoothstep(-12., -4., d) * smoothstep(12., 3., d)) * smoothstep(uEnd + 12., uEnd, d);
      hue += .012 * max(d, 0.);
    }
    float airborne = 0.;
    if (uArrowLeft > 0. && mark > 0. && leaves) {
      // Peel the tips off first. The road refills behind them as the arrow joins its trail.
      float lag = .37 * (1. - (s - uArrowAt) / uArrowLong) + .04 * aSeed.z;
      float age = max(0., uArrowLeft - lag);
      airborne = smoothstep(.02, .30, age) * smoothstep(0., .12, mark);
      vec3 from = mix(p, uArrowHome, .87 * smoothstep(.06, .62, age));
      vec3 tip = orbit(from, uArrowArm, age, -lag * mix(.95, .35, uCalm), 1.);
      p = mix(p, tip, smoothstep(0., .36, mark));
      light *= 1. - smoothstep(.18, .85, age) * smoothstep(0., .09, mark);
    }
    light *= edge * smoothstep(0., .12, uGrow * 1.12 - fromNear);
    // The horse stands on this road: it is darker under its belly, and glows softly where a hoof touches it.
    float tread = 0.;
    if (beat > .02 && uDeep > 0.) {
      vec2 o = p.xz - uBody.xy, q = vec2(dot(o, uBody.zw), dot(o, vec2(-uBody.w, uBody.z)));
      light *= 1. - .62 * uDeep * exp(-q.x * q.x * 1.3 - q.y * q.y * 6.);
      for (int i = 0; i < 4; i++) { vec2 h = p.xz - uHoof[i].xz; tread += uHoof[i].w * exp(-dot(h, h) * 14.); }
      tread *= uDeep;
      light *= 1. + 2.6 * tread;
    }
    vec4 view = viewMatrix * vec4(p, 1.);
    light *= exp(min(0., view.z + 6.) * .034);   // night air swallows the far road
    gl_Position = projectionMatrix * view;
    gl_PointSize = lens(view, world, light);
    vec3 road = mix(mix(spectrum(hue), vec3(.75, .84, 1.), .12), vec3(1., .70, .34), .42 * mark);
    road = mix(road, gild(.92), airborne);
    road = mix(road, vec3(1., .80, .56), min(.75, tread));
    if (roll > 0.) {
      // The outer strands rise and catch gold first. Two thin rainbow seams carry on around the bend.
      float strand = floor(aSeed.y * 30.);
      bool seam = aKind < .5 && (strand == 6. || strand == 22.);
      float rise = smoothstep(.19, .85, roll * (1. + .3 * abs(lane)));
      float tone = .17 + .68 * fract(.382 * strand) + .09 * sin(.41 * d + strand);
      if (!seam) road = mix(road, gild(tone), rise);
      light *= 1. - rise * (seam ? .2 : .44);
    }
    vColor = road * light * 1.5 * uDim;
  }
`

export function createRoad(path, count, lens, tube) {
  const table = new Float32Array(512 * 4)
  for (let i = 0; i < 512; i++) path.curve.getPointAt(i / 511).toArray(table, i * 4)
  const texture = new DataTexture(table, 512, 1, RGBAFormat, FloatType)
  texture.minFilter = texture.magFilter = NearestFilter
  texture.needsUpdate = true
  const random = randomSource(913), geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new BufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
  geometry.setAttribute('aKind', new BufferAttribute(Float32Array.from({ length: count }, () => random() < .56 ? 0 : 1), 1))
  const uniforms = {
    ...lens, ...tube, uSinkAt: { value: 0 }, uPull: { value: 0 }, uFar: { value: 0 },
    uArrow: { value: 0 }, uArrowAt: { value: 0 }, uArrowLong: { value: 10 }, uArrowGap: { value: 3 }, uArrowOver: { value: 0 },
    uArrowLeft: { value: -1 }, uArrowArm: { value: 0 }, uArrowHome: { value: new Vector3() },
    uPath: { value: texture }, uLength: { value: path.length }, uTravel: { value: 0 }, uGrow: { value: 0 },
    uHorse: { value: path.at }, uPace: { value: 1 },
    uHoof: { value: Array.from({ length: 4 }, () => new Vector4()) }, uBody: { value: new Vector4(0, 0, 1, 0) }, uDeep: { value: 1 },
  }
  const points = new Points(geometry, new ShaderMaterial({
    glslVersion: '300 es', uniforms, vertexShader: vertex,
    fragmentShader: `in vec3 vColor; out vec4 color; ${DISC} void main() { color = vec4(vColor * disc(), 1.); }`,
    blending: AdditiveBlending, transparent: true, depthWrite: false,
  }))
  points.frustumCulled = false
  points.renderOrder = 2
  return { objects: [points], uniforms, thin: scale => geometry.setDrawRange(0, Math.floor(count * scale)) }
}
