// Point sprites shared by every particle system. Particles away from the plane of focus
// grow into soft discs and lose brightness by the same amount, as through a real lens.
export const LENS = `
  uniform float uScale, uFocus, uAperture, uPixel;
  float lens(vec4 view, float world, inout float light) {
    float depth = max(.05, -view.z);
    float sharp = world * uScale / depth;
    float blur = uAperture * uScale * abs(1. / depth - 1. / uFocus);
    float size = sqrt(sharp * sharp + blur * blur);
    light *= sharp * sharp / max(size * size, 1e-6);
    // Below about a pixel and a half, dim instead of shrinking: no shimmer in the distance.
    float least = 1.5 * uPixel;
    if (size < least) { light *= size * size / (least * least); size = least; }
    light *= smoothstep(.25, 1.1, depth);
    return min(size, 90. * uPixel);
  }
`

export const DISC = `
  float disc() {
    float r = length(gl_PointCoord - .5) * 2.;
    return exp(-r * r * 2.6) * smoothstep(1., .7, r);
  }
`

export const PALETTE = `
  vec3 spectrum(float t) {
    // moon blue, teal, lavender, rose, apricot, champagne (linear)
    vec3 c[7] = vec3[7](vec3(.23,.43,.95), vec3(.14,.60,.62), vec3(.38,.29,.88),
      vec3(.80,.27,.50), vec3(.92,.40,.20), vec3(.90,.68,.38), vec3(.23,.43,.95));
    float x = fract(t) * 6.;
    int i = int(x);
    return mix(c[i], c[i + 1], smoothstep(0., 1., fract(x)));
  }
`
