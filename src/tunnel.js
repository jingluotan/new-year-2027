// The time tunnel. The spiral at the end of the road is its mouth: the arms run over the lip, into the tube, and on
// along its walls as winding ribbons. It lies in the world like the road does; the horse and the camera travel through it.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Points, ShaderMaterial, Vector3,
} from 'three'
import { randomSource } from './random.js'
import { JOIN } from './act2.js'
import { DISC, LENS } from './shared.glsl.js'

export const R = 3.4                       // the tube stands on the road: its middle is one radius above it
const FLARE = 3.5, LIP = 5.2, DEEP = 2.6   // the mouth: how much wider, metres along its surface, metres it reaches in
const BEND = [4.4, 17, 1.5, 12.5]          // to the side and upwards: how far, how quickly
const n = x => x.toFixed(3)

// The middle of the tube `d` metres behind its mouth, and its direction there.
export function tubeAt(d, mouth, way, middle, tangent) {
  const [a, p, b, q] = BEND, x = Math.max(0, d)
  middle.set(-way.z, 0, way.x).multiplyScalar(a * (1 - Math.cos(x / p))).addScaledVector(way, d).add(mouth)
  middle.y += b * (1 - Math.cos(x / q))
  tangent.set(-way.z, 0, way.x).multiplyScalar(a / p * Math.sin(x / p)).add(way)
  tangent.y += b / q * Math.sin(x / q)
  return tangent.normalize()
}

export const TUBE = `
  uniform vec3 uMouth, uWay; uniform float uEnd;
  // Middle of the tube and the two directions across it.
  vec3 tubeAt(float d, out vec3 side, out vec3 up) {
    float x = max(d, 0.);
    side = vec3(-uWay.z, 0., uWay.x); up = vec3(0., 1., 0.);
    vec3 middle = uMouth + uWay * d + side * ${n(BEND[0])} * (1. - cos(x / ${n(BEND[1])})) + up * ${n(BEND[2])} * (1. - cos(x / ${n(BEND[3])}));
    side = normalize(side - uWay * ${n(BEND[0] / BEND[1])} * sin(x / ${n(BEND[1])}));
    up = normalize(up - uWay * ${n(BEND[2] / BEND[3])} * sin(x / ${n(BEND[3])}));
    return middle;
  }
  // At its far end the tube opens into the light.
  float open(float d) { float e = smoothstep(uEnd - 10., uEnd + 8., d); return e * e * 5.; }
  const float TWIST = .19;                 // radians per metre: how the ribbons wind
  // Linear colours before bloom. Keep blue out of the body of the gold and save it for glints.
  vec3 gild(float tone) {
    vec3 metal = mix(vec3(.94, .205, .003), vec3(1., .555, .012), smoothstep(0., .6, tone));
    metal = mix(metal, vec3(1., .72, .16), smoothstep(.6, .89, tone));
    return mix(metal, vec3(1., .91, .61), smoothstep(.89, 1., tone));
  }
`

// One continuous route for the light itself, the sparks it sheds and the ribbon it draws.
// The first turn starts in front of the mouth. The light and its tail follow
// the same helix as the grains which stay behind to form the wall.
export const ORBIT = `
  ${TUBE}
  uniform float uSpin, uCalm, uRim, uHelix;
  uniform vec3 uPitch;
  const float JOIN = ${n(JOIN)};
  // The first second accelerates from 7 to 39 metres per second along the
  // surface. Compress this distance along the axis to wind several turns.
  float front(float age) {
    float t = max(0., age - JOIN);
    return t * (7. + 16. * min(t, 1.)) + 16. * max(0., t - 1.);
  }
  float run(float w) { return .56 * w + 7. * (1. - exp(-.28 * w)); }
  vec3 coilAxis() {
    return normalize(uWay + vec3(-uWay.z, 0., uWay.x) * uPitch.x + vec3(0., uPitch.y, 0.));
  }
  float spread(float arm) {
    return .67 * (arm - 2.) + .27 * sin(arm * 2.1 + uSpin * .8);
  }
  float reachOf(float arm, float s) {
    float band = .83 * sin(arm * 2.57 + .21 * s + .5 * uSpin);
    return (3.2 + 3.1 * exp(-s * .075) + band * exp(-s * .045)) * uPitch.z;
  }
  vec3 coilAt(float s, float arm, float stray, float lift, float settle,
              float wallDepth, float radius, float angle) {
    // Less distance per revolution deeper in the funnel.
    float z = .46 * s + 13.5 * (1. - exp(-s * .052)) - 9.;
    vec3 axis = coilAxis();
    vec3 side = normalize(cross(axis, vec3(0., 1., 0.))), up = cross(side, axis);
    vec3 middle = uMouth + z * axis;
    vec3 endSide, endUp, end = tubeAt(wallDepth, endSide, endUp);
    middle = mix(middle, end, settle);
    side = normalize(mix(side, endSide, settle));
    up = normalize(mix(up, endUp, settle));
    // Enter on the outside flank, keeping the opening clear even for the
    // last lights. Fan out along the first turn as the streams pick up speed.
    float enter = mix(2.17, 3.42, smoothstep(.25, .5, uPitch.y));
    float fan = smoothstep(0., 10., s);
    float a = enter + mix(.41, 1., fan) * spread(arm) + (.54 + .0035 * s) * s
      + (.16 + .48 * fan) * (uSpin - 1.65) + stray * .22;
    float r = reachOf(arm, s);
    a = mix(a, angle + 6.2832, settle);
    r = mix(r, radius, settle);
    return middle + (side * cos(a) + up * sin(a)) * r * lift;
  }
  vec3 orbit(vec3 from, float arm, float age, float offset, float lift) {
    float pull = smoothstep(0., JOIN, age);
    float s = run(front(age));
    float turn = (age - JOIN) * (1.3 + .15 * arm);
    vec3 tip = coilAt(s, arm, offset + min(0., turn) / .22, lift, 0., 0., 0., 0.);
    vec3 p = mix(from, tip, pull);
    // The tangent at the moving tip separates the incoming stream from the
    // opening. Follow that tangent at the grain's own depth, even from the side.
    if (uRim > 0. && pull < 1.) {
      vec3 axis = coilAxis(), centreAtRim = uMouth - 9. * axis;
      vec3 radial = normalize(tip - centreAtRim);
      vec3 ray = centreAtRim - cameraPosition;
      float depth = dot(p - cameraPosition, axis) / max(1., dot(ray, axis));
      vec3 centre = cameraPosition + ray * depth;
      float gap = (reachOf(arm, 0.) + 3. * (1. - pull)) * depth - dot(p - centre, radial);
      p += radial * max(0., gap) * uRim * smoothstep(0., .45, age);
    }
    return p;
  }
`

// Where a wall particle is. w: metres along the surface from the rim; at: its place around; lift: off the wall, in radii.
const WALL = `
  ${ORBIT}
  uniform float uEye, uFlow;
  vec3 wall(float w, float at, float lift, out float d, out float rim) {
    float t = clamp(w / ${n(LIP)}, 0., 1.);
    rim = (1. - t) * (1. - t);
    d = ${n(DEEP)} * t * t + max(0., w - ${n(LIP)});
    float r = ${n(R)} + ${n(FLARE)} * rim;
    float a = at - 2.6 * log(r / ${n(R)}) + TWIST * d + uSpin;
    vec3 side, up, middle = tubeAt(d, side, up);
    r = (r + open(d)) * lift;
    return middle + (side * cos(a) + up * sin(a)) * r;
  }
  // Each ribbon carries its own stream of particles. A broad highlight runs back towards the mouth.
  float flow(float place) {
    return uFlow * (.48 + 1.06 * fract(.38 * floor(place * 5.) + .12));
  }
  float shimmer(float w, float place) {
    float phase = .21 * w + .35 * flow(place) + floor(place * 5.) * 2.4 + fract(place * 5.) * .84;
    return pow(.5 + .5 * cos(phase), 5.);
  }
  // Five ribbons, woven from threads, with dark between them.
  float ribbon(float place, float thread, float w, float rim) {
    float arm = floor(place * 5.), stray = fract(place * 5.) - .5;
    float width = .53 + .58 * fract(.60 * arm + .22) + .11 * sin(.32 * w + 2. * arm);
    if (thread < .72) stray = (floor((stray + .5) * 7.) + .5) / 7. - .5 + (thread / .72 - .5) * .019 + .028 * sin(w * .45 + stray * 40.);
    return arm / 5. * 6.2832 + stray * (.42 + 1.12 * abs(stray)) * width * mix(.94, 1.83, sqrt(rim));
  }
  vec3 paint(float w, float place) {
    float arm = floor(place * 5.), lane = floor(fract(place * 5.) * 7.);
    // Colour stays with each woven thread, with a little variation over the length of the tube.
    float tone = fract(.34 + lane * .39 + arm * .57);
    return gild(.04 + .91 * tone + .09 * sin(w * .28 + arm * 2. + lane));
  }
`

export function createTunnel(count, lens, tube, sources) {
  const random = randomSource(505), geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new BufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
  geometry.setAttribute('aKind', new BufferAttribute(Float32Array.from({ length: count }, random), 1))
  // uEye: metres the camera is behind the mouth. uSpeed: metres per second.
  const uniforms = { ...lens, ...tube, uSources: { value: sources }, uTravel: { value: 0 }, uClose: { value: 0 },
    uFlow: { value: 0 }, uEye: { value: -40 }, uSpeed: { value: 0 }, uAspect: { value: 1 }, uGlow: { value: 0 }, uGlowAt: { value: new Vector3() }, uSwell: { value: 1 } }
  const look = { glslVersion: '300 es', uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false }
  const points = new Points(geometry, new ShaderMaterial({
    ...look,
    vertexShader: `
      in vec4 aSeed; in float aKind; uniform float uTime, uDim; out vec3 vColor;
      uniform vec4 uSources[${sources.length}]; uniform float uTravel, uClose;
      ${LENS}${WALL}
      void main() {
        // The mouth, the walls around us, the walls further on, and loose dust: each a stretch that moves along with
        // the camera while its particles stay where they are in the tube.
        bool lip = aKind < .30, near = aKind < .66, dust = aKind > .88;
        float span = lip ? 8. : near ? 25. : dust ? 40. : 62.;
        float start = lip ? 0. : max(0., uEye - 3.);
        float inside = mod(aSeed.x * span + flow(aSeed.y) - start, span), w = start + inside, more = fract(aSeed.w * 71.3);
        float light = smoothstep(0., .10 * span, inside) * smoothstep(span, span * .70, inside);
        if (!lip && start < .01) light = smoothstep(0., 1.2, inside) * smoothstep(span, span * .70, inside);
        // Each grain leaves one of the lights assigned to its ribbon. At first it trails
        // that light, then travels around the lip and down the wall to its own depth.
        float lane = floor(aSeed.y * 5.), age = 10., flying = 0., lag = 0.;
        vec4 source;
        if (uClose < 1.) {
          source = uSources[int(lane) + 5 * int(fract(aSeed.z * 91.7) * ${n(sources.length / 5)})];
          lag = fract(aSeed.w * 43.7) * 1.15 * (1. - uClose);
          age = uTravel - source.w - lag;
          if (age <= 0.) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 1.; vColor = vec3(0.); return; }
          float reach = front(age);
          flying = smoothstep(-1., 0., w - reach);
          w = min(w, reach);
        }
        float t = clamp(w / ${n(LIP)}, 0., 1.), rim = (1. - t) * (1. - t), d;
        bool arm = aSeed.w < .86 && !dust;
        float at = arm ? ribbon(aSeed.y, aSeed.z, w, rim) : aSeed.y * 6.2832;
        float lift = 1. + (more - .5) * mix(.07, .12, rim);
        if (dust) lift = mix(.24 + 1.52 * sqrt(more), .85 + .46 * more, uHelix);
        // Keep the advancing tips narrow as each new coil is wound. Only the
        // particles deposited behind them fan out into the full width of the wall.
        float coil = flying * smoothstep(1., 5., w);
        float gather = smoothstep(JOIN, JOIN + .62, age) * (1. - .86 * coil);
        at = mix(lane * 1.25664 - lag * mix(.95, .35, uCalm), at, gather);
        lift = mix(1., lift, gather);
        vec3 p = wall(w, at, lift, d, rim);
        float s = run(w);
        if (age < JOIN) {
          p = orbit(source.xyz, lane, age, at - lane * 1.25664, lift);
          p += (aSeed.zxw - .5) * (.028 + .49 * pow(more, 5.)) * smoothstep(0., .5, age) * (1. - smoothstep(.7, JOIN, age));
        } else if (uHelix > 0.) {
          float radius = ${n(R)} + ${n(FLARE)} * rim;
          float angle = at - 2.6 * log(radius / ${n(R)}) + TWIST * d + uSpin;
          float thread = at - lane * 1.25664;
          if (dust || !arm) thread += 9. * (aSeed.z - .5) * gather;
          float fine = arm ? mix(lift, 1., .58 * uHelix) : lift;
          fine += uHelix * gather * (more - .5) * (.013 + .23 * pow(aSeed.z, 5.));
          p = coilAt(s, lane, thread, fine, 1. - uHelix, d, radius + open(d), angle);
        }
        float spark = step(.984, fract(aSeed.w * 317.7));
        light *= arm ? (aSeed.z < .72 ? .84 : .33) : dust ? .41 : .12;
        if (arm) light *= .81 + .76 * shimmer(w, aSeed.y);
        light *= .72 + .28 * sin(uTime * 1.7 + aSeed.z * 60.) + spark * 1.9;
        light *= smoothstep(uEnd + 14., uEnd - 8., d);
        vec4 view = viewMatrix * vec4(p, 1.);
        // From outside the throat is dark and deep; inside, distance alone dims the walls.
        light *= mix(mix(1., .34, smoothstep(.5, 9., d)), exp(min(0., view.z + 5.) * .030), smoothstep(-9., 2., uEye));
        float tail = smoothstep(0., .18, age) * (.06 + .94 * smoothstep(.1, 1.6, age));
        tail *= mix(1., smoothstep(.74, 1.04, age), uRim);
        float head = 1. - smoothstep(.02, .19, lag);
        light *= mix(1., tail * (.25 + 1.1 * smoothstep(1.1, 0., lag) + head * 3.) * (.34 + 1.9 * step(.88, more)), flying);
        float depth = smoothstep(3., 11., w) * (1. - uClose);
        light *= 1. + depth * (1.6 + 3.5 * coil) * (1. - uHelix);
        float nearTurn = uHelix * smoothstep(15., 0., s) * smoothstep(.45, JOIN, age);
        float laying = smoothstep(.79, 1.38, age);
        float intensity = .67 + 1.95 * smoothstep(12., 21., s);
        float fade = .18 + .82 * smoothstep(0., 7., s + 2.5 * sin(lane * 2.5 + uSpin));
        light *= mix(1., intensity * fade * (arm ? 1. : 7.8), uHelix * laying);
        if (dust) light *= .6 + .4 * uClose;
        gl_Position = projectionMatrix * view;
        // The lens softens a few larger grains close to us. Keep the rest fine and unobtrusive.
        float grain = dust ? .013 + .021 * pow(aSeed.z, 12.) : .019;
        gl_PointSize = lens(view, grain + .026 * spark + nearTurn * .011, light);
        vec3 tint = mix(vec3(1., .82, .55), paint(w, aSeed.y), smoothstep(.85, 2.35, age));
        tint = mix(tint, gild(.8), .45 * coil);
        tint = mix(tint, gild(.17 + .15 * lane + .12 * sin(s + uSpin)), .68 * laying * uHelix);
        vColor = mix(tint, gild(.99), spark) * light * 1.85 * uDim;
      }`,
    fragmentShader: `in vec3 vColor; out vec4 color; ${DISC} void main() { color = vec4(vColor * disc(), 1.); }`,
  }))

  // The faster we go, the more the walls draw into fine lines, along the ribbons and never across them.
  const quads = new InstancedBufferGeometry(), streaks = Math.round(count / 14)
  quads.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  quads.setIndex([0, 1, 2, 0, 2, 3])
  quads.setAttribute('aSeed', new InstancedBufferAttribute(Float32Array.from({ length: streaks * 4 }, random), 4))
  quads.instanceCount = streaks
  const lines = new Mesh(quads, new ShaderMaterial({
    ...look, side: 2,
    vertexShader: `
      in vec4 aSeed; uniform float uDim, uSpeed, uAspect; out vec3 vColor; out vec2 vAt;
      ${LENS}${WALL}
      void main() {
        float span = 34., start = max(0., uEye - 1.), inside = mod(aSeed.x * span + flow(aSeed.y) - start, span), w = start + inside;
        float long_ = uSpeed * (.012 + .034 * aSeed.w * aSeed.w), d, rim, e;
        float at = ribbon(aSeed.y, aSeed.z, w, 0.), lift = 1. - .10 * fract(aSeed.w * 91.7);
        vec3 head = wall(w, at, lift, d, rim), tail = wall(w + long_, at, lift, e, rim);
        vec4 near = viewMatrix * vec4(head, 1.), far = viewMatrix * vec4(tail, 1.);
        float cut = clamp((-.6 - near.z) / min(-1e-4, far.z - near.z), 0., 1.);      // never through the lens
        near = mix(near, far, near.z > -.6 ? cut : 0.);
        vec4 a = projectionMatrix * near, b = projectionMatrix * far, here = position.x < 0. ? a : b;
        vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(uAspect, 1.);
        way = length(way) > 1e-5 ? normalize(way) : vec2(1., 0.);
        float depth = max(.6, -(position.x < 0. ? near.z : far.z)), sharp = .015 * uScale / depth, wide = clamp(sharp, 1.3 * uPixel, 6. * uPixel);
        here.xy += vec2(-way.y / uAspect, way.x) * position.y * wide / uScale * projectionMatrix[1][1] * here.w;
        gl_Position = far.z > -.6 ? vec4(2., 2., 2., 1.) : here;
        float light = min(1., sharp / wide) * smoothstep(0., 3., inside) * smoothstep(span, span - 12., inside) * smoothstep(.7, 2.6, depth);
        light *= smoothstep(3., 24., uSpeed) * (.30 + 1.1 * pow(aSeed.w, 4.)) * smoothstep(uEnd + 8., uEnd - 10., d) * smoothstep(${n(LIP)}, ${n(LIP + 4)}, w) * exp(-depth * .035);
        vColor = paint(w, aSeed.y) * light * (.89 + .98 * shimmer(w, aSeed.y)) * uDim;
        vAt = position.xy;
      }`,
    fragmentShader: `in vec3 vColor; in vec2 vAt; out vec4 color;
      void main() { color = vec4(vColor * exp(-vAt.y * vAt.y * 3.) * (1. - vAt.x * vAt.x), 1.); }`,
  }))

  // A hot core, soft diffraction rays and a gold fringe that falls away into blue.
  const square = new BufferGeometry()
  square.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  square.setIndex([0, 1, 2, 0, 2, 3])
  const glow = new Mesh(square, new ShaderMaterial({
    ...look, side: 2,
    vertexShader: `out vec2 vAt; uniform float uSwell; uniform vec3 uGlowAt;
      void main() { vec4 view = viewMatrix * vec4(uGlowAt, 1.); vAt = position.xy; view.xy += position.xy * 11. * uSwell; gl_Position = projectionMatrix * view; }`,
    fragmentShader: `in vec2 vAt; out vec4 color; uniform float uGlow, uDim;
      void main() {
        float rr = dot(vAt, vAt), r = sqrt(rr);
        vec2 p = abs(vAt);
        float rays = exp(-p.y * 145. - p.x * 6.) + .7 * exp(-p.x * 165. - p.y * 8.)
          + .48 * exp(-abs(p.x - p.y) * 91. - r * 9.);
        vec3 core = vec3(1., .95, .81) * (2.8 * exp(-rr * 390.) + .91 * rays);
        vec3 fringe = vec3(1., .65, .11) * (.68 * exp(-rr * 83.) + .23 * exp(-r * 8.));
        vec3 halo = vec3(.022, .037, .085) * exp(-rr * 8.);
        color = vec4((core + fringe + halo) * (1. - smoothstep(.62, 1., r)) * uGlow * uDim, 1.);
      }`,
  }))
  const objects = [glow, points, lines]
  for (const object of objects) { object.frustumCulled = false; object.renderOrder = 2; object.visible = false }
  return { objects, uniforms, thin(scale) { geometry.setDrawRange(0, Math.floor(count * scale)); quads.instanceCount = Math.floor(streaks * scale) } }
}
