export const NOISE = `
  float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return .5 * noise2(p) + .25 * noise2(p * 2.03 + 7.1) + .125 * noise2(p * 4.1 + 3.7) + .0625 * noise2(p * 8.3 + 1.9); }
`
// Light of up to four fireworks in the sky, on any surface.
export const BURSTS = `
  uniform vec4 uBurstAt[4]; uniform vec3 uBurstLight[4];
  vec3 bursts(vec3 p, vec3 n, vec3 v, float gloss, out vec3 shine) {
    vec3 sum = vec3(0.); shine = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec3 l = normalize(uBurstAt[i].xyz - p);
      sum += uBurstLight[i] * (.35 + .65 * max(0., dot(n, l))) * step(-.2, dot(n, l));
      shine += uBurstLight[i] * pow(max(0., dot(n, normalize(l + v))), gloss);
    }
    return sum;
  }
`
