import type { CardEffect } from './effect.js'

// Flammen und Funken.
export const fire: CardEffect = {
  colors: { primary: '#5a0c08', accent: '#ff7a1a' },
  haze: 0.35,
  soften: false,
  stars: 0.45,
  starDrift: 0.12,
  panelLight: 0.3,
  stillAt: 50,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec2 q = vec2(p.x - .5, 1. - p.y);
  float t = uTime * .55;
  vec2 w = vec2(fbm(q * 3. + vec2(0., -t * 1.6)), fbm(q * 3. + vec2(5.2, -t * 1.9)));
  float f = fbm(q * vec2(4.2, 2.3) + w * 1.7 + vec2(uTilt.x * .4, -t * 2.4));
  float body = smoothstep(.0, 1.05, f * 1.75 - q.y * .80 + abs(q.x) * 1.0 - .26);
  float hot = pow(clamp(body, 0., 1.), 1.6);
  vec3 c = vec3(.035, .006, .004) + vec3(1.5, .18, .02) * hot + vec3(1.3, .75, .08) * pow(hot, 3.) * 1.3 +
           vec3(1., .9, .6) * pow(hot, 8.) * 1.4;
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float sc = 9. + fl * 6.;
    vec2 e = vec2(p.x + sin(uTime * .9 + p.y * 6. + fl * 2.) * .025, p.y + uTime * (.16 + .07 * fl)) * sc;
    vec2 i = floor(e);
    vec2 d = fract(e) - (.25 + .5 * h2(i + fl * 17.));
    float r = h1(i + fl * 31.);
    if (r < .33)
      c += vec3(1.7, .62, .12) * .010 / (dot(d * vec2(1.6, 1.), d * vec2(1.6, 1.)) + .004) *
           (.35 + .65 * sin(uTime * 6. * r + r * 50.)) * smoothstep(.5, .1, length(d));
  }
  return max(c, 0.);
}
`,
}
