import type { CardEffect } from './effect.js'

// Fluessiges Gold, Strahlen und aufsteigender Goldstaub.
export const gold: CardEffect = {
  colors: { primary: '#594016', accent: '#ffb840' },
  haze: 0.35,
  soften: false,
  stars: 1,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 36,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec2 q = p - vec2(.5, .48);
  float r = length(q);
  vec2 dir = q / max(r, 1e-4);
  vec2 w = vec2(fbm(p * 2.6 + uTime * .07), fbm(p * 2.6 + vec2(4., -uTime * .09)));
  float h = fbm(p * 2.2 + w * 2.2), hx = fbm(p * 2.2 + vec2(.02, 0) + w * 2.2),
        hy = fbm(p * 2.2 + vec2(0, .02) + w * 2.2);
  vec2 n = vec2(hx - h, hy - h) * 34.;
  vec3 c = metal(p, n, vec3(.055, .020, .002), vec3(1., .64, .15));
  c *= .35 + .75 * smoothstep(.25, .7, h);
  // Strahlen ueber die Richtung statt ueber den Winkel, der links einen Sprung haette.
  float ray = pow(noise(rot(uTime * .02) * dir * 7. + 40.), 3.) + pow(noise(rot(-uTime * .01) * dir * 17. + 80.), 4.);
  c += vec3(1.4, .85, .28) * ray * exp(-r * 2.) * 1.3 + vec3(1.3, .8, .3) * exp(-r * 5.) * .7;
  return c + glitter(p, 62., .6, .10, vec3(1., .82, .42)) * 1.2 + glitter(p + 4., 120., .5, .1, vec3(1., .9, .6)) * .6 +
         dust(p, .10, .32, vec3(1.6, 1., .35)) * .9;
}
`,
}
