// One set of particles: born from the point of light, they are the words of the opening, then the year, then the arc, then the horse.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { samplePoints } from './horse.js'
import { randomSource } from './random.js'
import { DISC, LENS, PALETTE } from './shared.glsl.js'
import { WIDE } from './year.js'
import { ARC, BORN, SPREAD, STANDS, TRAVEL, TURN } from './timeline.js'

const YEAR_CENTRE = new Vector3(0, 1.34, 0)       // the middle of the screen
const LANDING = 27000   // particles that become the horse; the rest go down into the road
// Straight to the upper right corner, down the right side while it comes towards us, close past the lens, and back to the left.
const ARC_POINTS = [new Vector3(4.3, 3.7, -1.8), new Vector3(2.85, 1.7, 2.2), new Vector3(.75, 1.0, 4.6), new Vector3(-1.75, .75, 2.4)]

// Where the horse's skeleton puts a particle right now.
export const SKIN = `
  in vec4 skinWeight; in uvec4 aBone;
  uniform highp sampler2D uBones; uniform mat4 uBind;
  mat4 bone(uint i) {
    int width = textureSize(uBones, 0).x, at = int(i) * 4;
    ivec2 p = ivec2(at % width, at / width);
    return mat4(texelFetch(uBones, p, 0), texelFetch(uBones, p + ivec2(1, 0), 0),
      texelFetch(uBones, p + ivec2(2, 0), 0), texelFetch(uBones, p + ivec2(3, 0), 0));
  }
  mat4 skinned() {
    return (skinWeight.x * bone(aBone.x) + skinWeight.y * bone(aBone.y)
      + skinWeight.z * bone(aBone.z) + skinWeight.w * bone(aBone.w)) * uBind;
  }
`

const vertex = `
  in vec4 aColor, aSeed;
  in vec3 aYear; in vec4 aWord;                // aWord: its place in the words, and how bright it is there
  uniform float uShow, uCalm, uAsk, uTurn, uStood, uWords, uWordLight;
  uniform vec3 uCentre, uArc[4], uBack;
  uniform float uTime, uSince, uPace, uDim, uYear, uLand, uDeep; uniform vec3 uLit, uPoint, uChest;
  out vec3 vColor;
  ${LENS}${PALETTE}
  ${SKIN}
  vec3 drift(vec3 p, float t) {
    return vec3(sin(p.y * 1.7 + t) + sin(p.z * 2.3 - t * .7), sin(p.z * 1.9 + t * .8) + sin(p.x * 2.1 + t),
      sin(p.x * 1.6 - t * .9) + sin(p.y * 2.6 + t * .6)) * .5;
  }
  vec3 spline(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
    return .5 * (2. * b + (c - a) * t + (2. * a - 5. * b + 4. * c - d) * t * t + (3. * b - a - 3. * c + d) * t * t * t);
  }
  void main() {
    mat4 skin = skinned();
    vec3 horse = (skin * vec4(position, 1.)).xyz;
    vec3 n = normalize(mat3(skin) * normal);
    float kind = aColor.a;

    // Out of the point of light: every particle goes straight to its own place, on a slightly bent way: across first, then up or down. The middle fills first.
    // Its place is in the words; without words (uAsk 0) it is in the year.
    vec3 figure = aYear * uYear, word = mix(figure, aWord.xyz, uAsk);
    float age = uShow - ${BORN.toFixed(2)} - ${SPREAD.toFixed(2)} * (.42 * smoothstep(0., 1., length(word.xy) / (uYear * ${(WIDE / 2).toFixed(2)})) + .58 * aSeed.x), u = uCalm > .5 ? 1. : clamp(age / ${TRAVEL.toFixed(2)}, 0., 1.);
    float home = 1. - pow(1. - u, 3.), born = uCalm > .5 ? smoothstep(${BORN.toFixed(2)}, ${(STANDS - .2).toFixed(2)}, uShow) : smoothstep(0., .25, age), fresh = uCalm > .5 ? 0. : step(1., u) * exp(-(age - ${TRAVEL.toFixed(2)}) * 3.5) + smoothstep(.8, 1., u) * step(u, .9999);
    float loose = 1. - home;
    vec3 year = word * vec3(home, home * mix(home, 1., .35), home);
    // The words lie in one narrow band: on the way to them every particle keeps to an arc of its own, or they would all fly along the same few lines.
    float tiny = uAsk * step(aWord.w, .5);
    year.y += uAsk * sin(3.1416 * home) * (aSeed.y + fract(aSeed.x * 7.3) - 1.) * .42 * uYear * length(word.xy) / (.6 + length(word.xy)) * (1. - tiny);
    // The click: the words burst outwards a little, and the same particles gather as the year. figured: 0 in the words, 1 in the year.
    float turn_ = uAsk > .5 ? max(uTurn, 0.) : 99., late = .24 * aSeed.x, blow = 1. - exp(-max(turn_ - .4 * late, 0.) * 4.2), gather = clamp((turn_ - .20 - late) / ${(TURN - .44).toFixed(2)}, 0., 1.);
    float figured = gather * gather * gather * (gather * (gather * 6. - 15.) + 10.);
    // Outwards from the letter in every direction, most of them a little, a few far; the small line below joins the large one.
    vec3 any = vec3(aSeed.y, aSeed.z, fract(aSeed.x * 31.7)) + vec3(fract(aSeed.z * 23.1), fract(aSeed.x * 13.9), fract(aSeed.y * 41.3)) - 1.;
    vec3 out_ = vec3(word.x * .10, word.y * mix(.1, -.8, tiny), 0.) + any * vec3(1.0, 1.35, 1.6) * max(uYear, .8) * (.42 + 1.3 * pow(fract(aSeed.x * 17.3), 2.));
    if (uCalm > .5) {                                   // less motion: each changes its place in the dark, at a moment of its own
      float when = .25 + ${(TURN - .55).toFixed(2)} * aSeed.x; figured = step(when, turn_); born *= mix(1., smoothstep(0., .25, abs(turn_ - when)), uAsk * step(0., uTurn)); blow = 0.;
    }
    year = mix(year + out_ * blow, figure, figured);
    float flown = blow * (1. - figured);
    if (uAsk > .5 && uCalm < .5) fresh = mix(fresh * (1. - blow), exp(-max(turn_ - late - ${(TURN - .2).toFixed(2)}, 0.) * 3.) * smoothstep(.9, 1., figured), figured);
    year += uCentre + drift(year * 1.3 + aSeed.xyz * 6., uTime * .5) * .006 * home * mix(.35, 1., figured);
    // The pointer: where it is, the hologram gives way a little and brightens.
    vec2 off = year.xy - uPoint.xy; float touch = uPoint.z * exp(-dot(off, off) * 5.) * (1. - smoothstep(-.3, .3, uSince));
    year += vec3(off * .20, .30 * (aSeed.w - .3)) * touch;

    // Each particle leaves in its turn, so the arc is one long stream. The hooves arrive first, the ears last.
    float turnOf = clamp(.55 * aSeed.x + .45 * horse.y / 2.6, 0., 1.);
    float travel = clamp((uSince - .92 * turnOf) / ${(ARC - .92).toFixed(2)}, 0., 1.);
    float s = mix(travel, travel * travel * (3. - 2. * travel), .55);
    float leg = min(s * 5., 4.9999);
    int i = int(leg);
    // No two particles turn at quite the same place, so the bend has no edge.
    vec3 turn = uArc[0] + (aSeed.wzy - .5) * vec3(1.1, .9, 1.6);
    vec3 wide = aSeed.zxw - .5;
    vec3 k[6] = vec3[6](year, turn, uArc[1] + wide * .5, uArc[2] + wide * .5, mix(uArc[3], horse, .30) + wide * vec3(1.5, .9, 1.2), horse);
    vec3 before = i == 0 ? 2. * k[0] - k[1] : k[i - 1];
    vec3 after = i == 4 ? k[5] : k[min(i + 2, 5)];
    vec3 p = spline(before, k[i], k[i + 1], after, leg - float(i));
    float flying = smoothstep(0., .14, s) * smoothstep(1., .8, s);
    float around = aSeed.y * 6.2832 + s * 8.;
    float radius = (.06 + .50 * pow(aSeed.z, 2.6)) * flying;
    p += vec3(.35 * cos(around), sin(around), cos(around)) * radius + drift(p * .8, uTime) * .10 * flying;
    // First breath after the click: the figures loosen before they are carried away.
    float burst = smoothstep(0., .5, uSince) * (1. - smoothstep(0., .14, s));
    p += (normalize(aSeed.yzw - .5) * (.2 + .8 * aSeed.x) + drift(year * 1.4, uTime)) * .30 * burst;
    float settled = smoothstep(.86, 1., s);

    vec4 view = viewMatrix * vec4(p, 1.);
    float facing = dot(n, normalize(cameraPosition - horse));
    float rim = pow(1. - clamp(abs(facing), 0., 1.), 2.2);
    float twinkle = .75 + .25 * sin(uTime * (1. + 2.5 * aSeed.w) + aSeed.z * 40.);
    bool hair = kind > 1.5, detail = kind > .5 && !hair;

    float star = step(.97, aSeed.w);
    float bodyLight = (hair ? .62 : detail ? 1.15 : .42 + .9 * star) + 1.7 * pow(1. - clamp(abs(facing), 0., 1.), 3.);
    if (!hair) bodyLight *= smoothstep(-.35, .1, facing);
    float bodySize = hair ? .0112 : .0108 + .003 * rim + .010 * star;
    // Depth in the light: a soft lamp from above on our side models the round body, and what is nearer is brighter and drawn with larger grains than what is further away.
    float nearer = clamp((length(uChest - cameraPosition) - length(horse - cameraPosition)) / 1.3, -1., 1.) * uDeep;
    float lamp = max(0., dot(n, normalize(normalize(cameraPosition - horse) + vec3(-.55, .75, 0.))));
    if (!hair && !detail) bodyLight *= mix(1., .50 + 1.25 * lamp * lamp, uDeep);
    bodyLight *= nearer > 0. ? 1. + (hair ? .12 : .55) * nearer : 1. + .62 * nearer;
    bodySize *= 1. + .30 * nearer;
    float yearLight = .20 + 2.4 * pow(aSeed.w, 14.) * twinkle + .20 * smoothstep(-1., 1., aYear.y) * figured + -.03 * (1. - figured);
    // Fine lines across the figures, as in a projection; and brighter for a moment when it has arrived.
    yearLight *= mix(1., .80 + .34 * sin(aYear.y * 92. - uTime * 1.2), figured) * (1. + .9 * fresh) * (1. + 1.1 * touch);
    // A gleam passes over the words now and then while they wait, and once over the year. The light of the words breathes: it asks for the click.
    float wait = max(uShow - ${STANDS.toFixed(2)}, 0.), over = word.x / uYear + word.y * .35 - mod(wait, 7.) * 1.7 + 4.4, once = aYear.x + aYear.y * .35 - (uAsk > .5 ? uStood * 4.4 - 3.5 : mod(uStood, 9.) * 1.3 - 4.2);
    yearLight *= 1. + 1.2 * (1. - uCalm) * (uAsk * (1. - blow) * step(0., -uTurn) * exp(-over * over * 1.8) * step(.01, wait) + figured * exp(-once * once * 1.6) * (1. - smoothstep(-.6, 0., uSince)) * step(0., uStood));
    yearLight *= 1. + uAsk * (1. - figured) * .30 * (.5 - .5 * cos(wait * 1.35));
    vec3 yearColor = mix(vec3(.42, .62, 1.), vec3(1., .72, .52), smoothstep(-.8, .9, mix(word.x / uYear * .30 - word.y * .5, aYear.x * .22 - aYear.y * .5, figured) + (aSeed.z - .5) * .9));
    // The same grains on less room, on a narrow screen. The words need only the first of them; the others lie in the dark behind and light up as the words break.
    yearLight *= mix(uWordLight * aWord.w * mix(step(float(gl_VertexID), uWords), 1., smoothstep(.25, 1., flown)), pow(uYear, .9), max(figured, 1. - uAsk));
    yearLight *= 1. + .5 * flown;
    // On the way they carry the warm light of the point; where they crowd around it each gives less, so it stays a point.
    float near = length((year - uCentre) / uYear);
    yearColor = mix(yearColor, vec3(1., .74, .44), loose * .8 * (1. - .6 * aSeed.y));
    yearLight = mix(yearLight, (.030 + .75 * pow(aSeed.w, 9.)) * mix(.12, 1., smoothstep(.0, .9, near)), smoothstep(0., .16, loose)) * born;
    // Only every third one is seen on its way; the others light up as they come to their stroke, so the stream stays thin and the figures clear.
    yearLight *= mix(1., mix(.03, 1.25, step(aSeed.y, .34)), smoothstep(.02, .14, loose) * (1. - uCalm));
    yearLight *= mix(1., max(smoothstep(0., .3, blow), figured), tiny);      // the small line stands in clear ink (title.js); its grains, thicker than its strokes, only light up as it breaks
    vec3 arcColor = mix(spectrum(aSeed.z * .8 + s * .5), vec3(.8, .88, 1.), .25);

    vec3 color = mix(mix(yearColor * yearLight, arcColor * .36, smoothstep(.0, .2, s)), aColor.rgb * vec3(.66, .78, .92) * bodyLight * twinkle, settled);
    float world = mix(mix(mix(mix(.0068 + .0075 * pow(aSeed.w, 9.), .0115, max(figured, 1. - uAsk)), .0085 + .013 * pow(aSeed.w, 9.), loose), .015 + .028 * pow(aSeed.w, 9.), smoothstep(0., .2, s)), bodySize, settled);
    float light = 1.;
    // The stream is dense where it passes the lens and where it gathers; keep both from burning white.
    light *= 1. - .74 * smoothstep(.16, .40, s) * smoothstep(1., .90, s) * smoothstep(1.1, .25, aSeed.z);

    // Some hair particles leave the tips and trail behind; a few arc particles never land.
    if (aSeed.y < .16 && hair) {
      float age = fract(uTime * (.22 + .2 * aSeed.x) + aSeed.z);
      p += settled * (uBack * age * (.35 + 1.5 * uPace) * (.4 + aSeed.w) + drift(horse * 2. + aSeed.xyz, uTime) * .2 * age);
      light *= mix(1., (1. - age) * (1. - age), settled);
    }
    if (float(gl_VertexID) > uLand) light *= 1. - smoothstep(.5, .86, s);

    view = viewMatrix * vec4(p, 1.);
    // Keep surface particles just in front of the depth-only body.
    view.z += .05 * settled;
    gl_Position = projectionMatrix * view;
    gl_PointSize = lens(view, world, light);
    // Reflections from the tunnel graze the silhouette, leaving cool moonlight on the body.
    float inTunnel = min(1., uLit.r) * settled;
    color *= mix(vec3(1.), vec3(1., .78, .18), inTunnel * sqrt(rim));
    vec3 reflection = uLit * (hair ? .08 + .18 * rim : 1.1 * rim);
    color += (reflection * settled + vec3(.055, .13, .34) * inTunnel * (1. - rim)) * (.6 + .4 * twinkle);
    vColor = color * light * 2.1 * mix(1., uDim, settled);
  }
`

export function createHero(horse, year, count, lens) {
  const sample = samplePoints(horse.mesh, count), random = randomSource(77)
  const geometry = new BufferGeometry()
  const seeds = Float32Array.from({ length: count * 4 }, random)
  geometry.setAttribute('position', new BufferAttribute(sample.position, 3))
  geometry.setAttribute('normal', new BufferAttribute(sample.normal, 3))
  geometry.setAttribute('aColor', new BufferAttribute(sample.color, 4))
  const bones = new BufferAttribute(sample.skinIndex, 4)
  bones.gpuType = 1013   // IntType: read the bone numbers as integers
  geometry.setAttribute('aBone', bones)
  geometry.setAttribute('skinWeight', new BufferAttribute(sample.skinWeight, 4))
  geometry.setAttribute('aYear', new BufferAttribute(year, 3))
  const words = new BufferAttribute(new Float32Array(count * 4), 4)
  geometry.setAttribute('aWord', words)
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4))
  const uniforms = {
    ...lens, uBones: { value: horse.mesh.skeleton.boneTexture }, uBind: { value: horse.mesh.bindMatrix },
    uCentre: { value: YEAR_CENTRE }, uArc: { value: ARC_POINTS }, uBack: { value: new Vector3() },
    uSince: { value: -1 }, uYear: { value: 1 }, uLand: { value: LANDING }, uPace: { value: 1 }, uLit: { value: new Vector3() }, uPoint: { value: new Vector3(0, 9, 0) }, uDeep: { value: 1 }, uChest: { value: new Vector3() },
    uShow: { value: 0 }, uCalm: { value: 0 },
    uAsk: { value: 0 }, uTurn: { value: -1 }, uStood: { value: -9 }, uWords: { value: count }, uWordLight: { value: 1 },      // are there words; seconds since the click; since the year stands
  }
  const points = new Points(geometry, new ShaderMaterial({
      glslVersion: '300 es', uniforms: uniforms, vertexShader: vertex,
      fragmentShader: `in vec3 vColor; out vec4 color; ${DISC} void main() { color = vec4(vColor * disc(), 1.); }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }))
  points.frustumCulled = false
  points.renderOrder = 3
  // Who stands on the left of the words will stand on the left of the year: no way is long and none cross.
  const fromLeft = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => year[a * 3] - year[b * 3])
  // `places`: for every particle [x, y, z, light], in metres from the middle. `shown`: how many of them are seen while the words stand; `light`: of each.
  function write(places, shown, light) {
    places.sort((a, b) => a[0] - b[0]).forEach((place, k) => words.array.set(place, fromLeft[k] * 4))
    words.needsUpdate = true
    uniforms.uAsk.value = 1; uniforms.uWords.value = shown; uniforms.uWordLight.value = light
  }
  return { objects: [points], geometry, uniforms, count, write, thin: scale => geometry.setDrawRange(0, Math.floor(count * scale)) }
}
