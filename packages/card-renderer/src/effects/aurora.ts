import type { CardEffect } from './effect.js'

// Polarlicht.
export const aurora: CardEffect = {
  haze: 0.12,
  soften: true,
  stars: 0.45,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 57,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec3 c = uA * .10 + vec3(.004, .006, .012);
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    float x = p.x * 1.3 + f * .7 + uTilt.x * .1 * (f + 1.);
    float y = .30 + f * .10 + .20 * (fbm(vec2(x * 1.5 + uTime * .06 * (f + 1.), f * 9. + uTime * .05)) - .5) * 2.;
    float d = y - p.y + .20;
    float curtain = smoothstep(-.02, .03, d) * exp(-max(d, 0.) * 3.6);
    float ray = .35 + 1.1 * pow(noise(vec2(x * 26. + uTime * .35 * (mod(f, 2.) * 2. - 1.), f * 4.)), 2.);
    vec3 k = mix(uB, pal(.45 + f * .13 + d * .5), .38);
    c += k * curtain * ray * .62 + mix(k, vec3(1), .4) * exp(-abs(d) * 70.) * ray * .35;
  }
  return c + dust(p, .03, .24, uB * .8 + .4) * .7 + glitter(p, 95., .10, .4, vec3(1)) * .6;
}
`,
}
