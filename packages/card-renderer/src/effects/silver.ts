import type { CardEffect } from './effect.js'

// Geschliffenes Eis, durch das Licht wandert.
export const silver: CardEffect = {
  colors: { primary: '#434f59', accent: '#bfe0ff' },
  haze: 0.35,
  soften: false,
  stars: 0.7,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 33,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec2 q = rot(-.5) * p;
  vec3 v = voro(q * vec2(1.5, 3.6) + 2.);
  vec2 n = (h2(v.yz) - .5) * 2.2;
  float brush = noise(rot(n.x * 2.) * p * vec2(240., 5.)) - .5;
  vec3 c = metal(p, n + brush * .35, vec3(.018, .028, .048), vec3(.62, .74, .88));
  c *= c * .5 + .55;
  float run = exp(-pow(fract(h1(v.yz) + p.y * .35 - uTime * .12) - .5, 2.) * 50.);
  c += vec3(.65, .88, 1.) * exp(-v.x * 55.) * (.25 + 1.6 * run) + vec3(.35, .65, 1.) * exp(-v.x * 9.) * run * .35;
  c += pal(p.x * .8 + p.y * .6 + uTilt.x + uTime * .05) * .08;
  return c + glitter(p, 85., .55, .45, vec3(.85, .95, 1.)) * 1.1 + dust(p, -.05, .2, vec3(.7, .9, 1.1)) * .6;
}
`,
}
