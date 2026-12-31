import type { CardEffect } from './effect.js'

// Gehaemmertes Metall, in den Fugen glueht es.
export const bronze: CardEffect = {
  colors: { primary: '#592d12', accent: '#ff8033' },
  haze: 0.35,
  soften: false,
  stars: 0.35,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 30,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec2 q = rot(.3) * p * 7.;
  vec3 v = voro(q);
  vec2 n = (h2(v.yz) - .5) * 1.7 + (fbm(p * 16.) - .5) * .5;
  vec3 c = metal(p, n, vec3(.045, .014, .005), vec3(.80, .36, .13)) * (.30 + .75 * fbm(p * 3. + 4.));
  float heat = smoothstep(.38, .72, fbm(p * 2.4 + vec2(uTime * .05, uTime * .16))) * smoothstep(-.1, 1., p.y);
  c += vec3(1.5, .42, .07) * exp(-v.x * 26.) * heat * 1.5 + vec3(1., .25, .03) * exp(-v.x * 6.) * heat * .35;
  return c + dust(p, .07, .16, vec3(1.4, .6, .2)) * .7;
}
`,
}
