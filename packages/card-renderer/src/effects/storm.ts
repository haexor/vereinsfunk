import type { CardEffect } from './effect.js'

// Blitze in Gewitterwolken.
export const storm: CardEffect = {
  haze: 0.12,
  soften: true,
  stars: 0.45,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 45,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  float m = fbm(p * 2.6 + vec2(uTime * .05, -uTime * .07) + fbm(p * 3. + uTime * .06) * 1.3);
  vec3 c = uA * .10 + mix(uA * 1.2, uB, .30) * pow(m, 3.2) * 2.2;
  for (int i = 0; i < 4; i++) {
    float f = float(i), beat = uTime * (.42 + .09 * f) + f * .37, k = floor(beat), ph = fract(beat);
    float x0 = (i < 2 ? .10 : .90) + (h1(vec2(k, f)) - .5) * .34;
    float y = p.y * 2.4;
    float x = x0 + (noise(vec2(y * 1.3, k * 7. + f * 13.)) - .5) * .42 + (noise(vec2(y * 5., k * 3. + f)) - .5) * .13 +
              (noise(vec2(y * 17. + uTime * 2., k + f * 5.)) - .5) * .035;
    float d = abs(p.x - x), fade = smoothstep(0., .05, ph) * exp(-ph * 2.6);
    c += (mix(uB, vec3(1), .35) * .0065 / (d + .0022) + uB * exp(-d * 9.) * .55 * (.4 + m)) * fade;
    float bx = x + (p.y - .35 - h1(vec2(k, f + 3.)) * .4) * (h1(vec2(f, k)) - .5) * 1.7 +
               (noise(vec2(y * 9., k + f * 2.)) - .5) * .08;
    c += uB * .0022 / (abs(p.x - bx) + .002) * fade * step(.35 + h1(vec2(k, f + 3.)) * .4, p.y) *
         smoothstep(.95, .5, p.y);
  }
  return c + dust(p, .12, .26, uB * 1.4 + .15);
}
`,
}
