import type { CardEffect } from './effect.js'

// Feuerwerk am Nachthimmel.
export const fireworks: CardEffect = {
  haze: 0.12,
  soften: true,
  stars: 0.45,
  starDrift: 0.02,
  panelLight: 1,
  stillAt: 48,
  glsl: /* glsl */ `
vec3 material(vec2 p) {
  vec3 c = uA * .13 * (1.3 - p.y * .6) + uA * .35 * pow(fbm(p * 2.5 + uTime * .03), 3.);
  for (int i = 0; i < 7; i++) {
    float f = float(i), beat = uTime * .34 + f * .143 * 3., k = floor(beat), t = fract(beat);
    vec2 o = vec2(.5 + (mod(f, 2.) * 2. - 1.) * (.20 + .25 * h1(vec2(k, f))), .16 + .52 * h1(vec2(f, k + 3.)));
    vec2 q = p - o;
    q.y -= t * t * .10;
    float r = length(q), a = atan(q.y, q.x) / (2. * PI);
    vec3 k1 = mix(mix(uB, vec3(1., .72, .25), step(.5, h1(vec2(k, f + 8.)))), pal(h1(vec2(k, f))), .35);
    for (int l = 0; l < 3; l++) {
      float fl = float(l), cnt = 16. + fl * 7., s = mod(floor(a * cnt + fl * .33), cnt),
            R = (1. - exp(-t * 4.5)) * (.27 - .065 * fl) * (.75 + .35 * h1(vec2(s, k + f + fl)));
      float ang = (s + .5 - fl * .33) / cnt * 2. * PI;
      vec2 dir = vec2(cos(ang), sin(ang));
      float along = dot(q, dir), side = abs(dot(q, vec2(-dir.y, dir.x)));
      float tail = smoothstep(R - .10 * (1. - t) - .02, R, along) * step(along, R + .004);
      float fade = pow(1. - t, 1.5);
      float spark = .55 + .45 * sin(uTime * 22. * h1(vec2(s, f)) + s * 9.);
      c += k1 *
           (tail * .0011 / (side * side * 22. + side * .12 + .0004) * .55 +
            .00022 / (dot(q - dir * R, q - dir * R) + .00005) * spark) *
           fade;
    }
    c += k1 * exp(-r * 9.) * exp(-t * 9.) * 1.6 + k1 * exp(-r * 4.) * .10 * (1. - t);
  }
  return c + dust(p, -.06, .24, vec3(1.3, .95, .5)) * .7;
}
`,
}
