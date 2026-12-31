import type { CardEffect } from './effect.js'

// Kristall, der das Licht in Farben bricht.
export const crystal: CardEffect = {
  haze: 0.35,
  soften: false,
  stars: 1,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 39,
  glsl: /* glsl */ `
float shard(vec2 p, out vec2 n, out float edge) {
  vec3 v = voro(rot(.55) * p * vec2(2.1, 5.2));
  n = (h2(v.yz + .5) - .5) * 2.6;
  edge = exp(-v.x * 42.);
  return h1(v.yz + 8.);
}

vec3 material(vec2 p) {
  vec3 c = vec3(0);
  vec2 n;
  float ed;
  vec2 q = p - vec2(.5, .5);
  q *= 1. + .35 * dot(q, q);
  float s = shard(q + 3., n, ed);
  vec2 off = n * .035;
  for (int i = 0; i < 3; i++) {
    vec2 m;
    float e2;
    float o = 1. + float(i) * .28;
    float s2 = shard((q + off * o) * 1.55 + 9., m, e2);
    float l = env(n * .8 + m * .7 + uTilt * 1.8 + vec2(uTime * .12, p.y) + float(i) * .10);
    c[i] = l * .62 + e2 * .35 * l + s2 * .05;
  }
  vec3 tint = mix(uA * 1.6 + .02, uB, .2 + .55 * s);
  c = pow(max(c, 0.), vec3(1.5)) * 1.25;
  c = c * mix(tint, vec3(1.), .22) +
      pal(s * 2. + n.x * .35 + uTilt.x * .8 + uTime * .06) * pow(max(c.g, 0.), 1.6) * .55;
  c += mix(uB, vec3(1), .5) * ed * (.12 + .9 * env(n + uTilt * 2.4 + uTime * .16));
  return c + glitter(p, 80., .4, .8, vec3(1)) * 1.1 + dust(p, .05, .22, uB * 1.2 + .3) * .8;
}
`,
}
