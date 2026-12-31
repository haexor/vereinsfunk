import type { CardEffect } from './effect.js'

// Taktiktafel als Hologramm.
export const hologram: CardEffect = {
  haze: 0.12,
  soften: true,
  stars: 0.45,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 54,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec3 c = uA * .09 + uA * .5 * exp(-length(p - vec2(.5, .5)) * 3.);
  float z = .50 / max(p.y - .30, .02);
  vec2 g = vec2((p.x - .5 + uTilt.x * .06) * z * 2.4, z * 2.4 + uTime * .22);
  vec2 w = fwidth(g) * 1.1;
  vec2 l = smoothstep(w + .03, vec2(0), abs(fract(g) - .5));
  c += uB * max(l.x, l.y) * smoothstep(.36, .75, p.y) * .55;
  vec2 q = p - vec2(.5, .44);
  q = rot(uTime * .10) * q;
  float r = length(q), a = atan(q.y, q.x);
  for (int i = 0; i < 4; i++) {
    float f = float(i), R = .27 + f * .075;
    float seg = step(.25 + .15 * f, fract(a / (2. * PI) * (3. + f * 2.) + uTime * .07 * (mod(f, 2.) * 2. - 1.)));
    c += uB * (.0016 / (abs(r - R) + .0016)) * seg * (.8 - .14 * f);
  }
  for (int i = 0; i < 5; i++) {
    float f = float(i), t = uTime * .22 + f * .2, k = floor(t), u = fract(t);
    vec2 A = vec2(.05 + .9 * h1(vec2(k, f)), .85),
         B = vec2(.05 + .9 * h1(vec2(f, k + 4.)), .10 + .35 * h1(vec2(k + 2., f)));
    vec2 e = B - A, m = p - A;
    float s = clamp(dot(m, e) / dot(e, e), 0., 1.);
    vec2 bow = vec2(-e.y, e.x) * sin(s * PI) * .22 * (h1(vec2(f, k)) - .5) * 2.;
    float d = length(m - e * s - bow);
    float vis = smoothstep(u * 1.5, u * 1.5 - .02, s) * smoothstep(1., .7, u);
    c += mix(uB, vec3(1), .3) * .0028 / (d + .0018) * vis * step(.4, fract(s * 16.));
    c +=
        vec3(1) * .0006 /
        (dot(m - e * min(u * 1.5, 1.) - vec2(-e.y, e.x) * sin(min(u * 1.5, 1.) * PI) * .22 * (h1(vec2(f, k)) - .5) * 2.,
             m - e * min(u * 1.5, 1.) -
                 vec2(-e.y, e.x) * sin(min(u * 1.5, 1.) * PI) * .22 * (h1(vec2(f, k)) - .5) * 2.) +
         .0003) *
        smoothstep(1., .7, u) * .6;
  }
  c *= .86 + .14 * sin(p.y * 620.);
  c += uB * exp(-pow(fract(p.y * .7 - uTime * .14) - .5, 2.) * 900.) * .22;
  return c + dust(p, .06, .16, uB) * .7;
}
`,
}
