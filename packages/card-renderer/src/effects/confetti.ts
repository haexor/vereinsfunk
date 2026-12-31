import type { CardEffect } from './effect.js'

// Konfettiregen im Scheinwerferlicht.
export const confetti: CardEffect = {
  haze: 0.12,
  soften: true,
  stars: 0.45,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 51,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec3 c = uA * .10;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec2 q = p - vec2(.08 + f * .28, -.12);
    float a = atan(q.x, q.y) + .32 * sin(uTime * .45 + f * 1.9);
    c += mix(uB, vec3(1), .25) * exp(-a * a * 110.) * exp(-length(q) * 1.0) * .75 *
         (.6 + .8 * fbm(p * 4. + vec2(0, uTime * .12)));
  }
  for (int l = 0; l < 5; l++) {
    float fl = float(l), sc = 5. + fl * 2.2;
    vec2 e = vec2(p.x + .03 * sin(uTime * .7 + fl * 2. + p.y * 4.) + uTilt.x * .05 * (5. - fl) * .4,
                  p.y - uTime * (.17 - .018 * fl)) *
             sc;
    e.x += fl * 3.7;
    vec2 i = floor(e);
    float r = h1(i + fl * 13.);
    if (r > .62) continue;
    vec2 d = fract(e) - (.3 + .4 * h2(i + fl * 7.));
    d = rot(r * 20. + uTime * (r - .3) * 3.) * d;
    float flip = cos(uTime * (2. + 5. * r) + r * 30.);
    d.y /= max(abs(flip), .08);
    float sh = smoothstep(.02, .0, max(abs(d.x) - .13, abs(d.y) - .075));
    float pick = h1(i + fl * 3. + 5.);
    vec3 k = pick < .35 ? uB : pick < .55 ? vec3(1) : pick < .75 ? vec3(1., .68, .18) : pal(pick * 5.);
    c = mix(c, k * (.22 + 1.5 * pow(abs(flip), 5.)) * (1. - fl * .10), sh);
  }
  return c + glitter(p, 70., .16, .6, vec3(1)) * .8;
}
`,
}
