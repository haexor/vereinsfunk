// Bausteine, die sich alle Effekte teilen. Erwartet die Uniforms uTime, uTilt, uA (dunkle Farbe) und uB (Leuchtfarbe).
export const COMMON = /* glsl */ `
#define PI 3.14159265

// pow() ist fuer negative Zahlen nicht festgelegt, deshalb quadrieren wir selbst.
float sq(float x) { return x * x; }

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float h1(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 h2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot(.6) * p * 2.03 + 7.1;
    a *= .5;
  }
  return v;
}

vec3 pal(float t) { return .5 + .5 * cos(6.2832 * (t + vec3(0., .33, .67))); }

// x: Abstand zur Zellgrenze, yz: Zelle
vec3 voro(vec2 p) {
  vec2 n = floor(p), f = fract(p), mg = vec2(0), mr = vec2(0);
  float md = 8.;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), r = g + h2(n + g) - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  md = 8.;
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(i, j), r = g + h2(n + g) - f;
      if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(.5 * (mr + r), normalize(r - mr)));
    }
  return vec3(md, n + mg);
}

// Studiolicht: weiche Leuchten, die sich in Metall und Kristall spiegeln
float env(vec2 a) {
  return .16 + 1.5 * pow(.5 + .5 * sin(a.x * 4.2 + a.y * 1.7), 7.) +
         .9 * pow(.5 + .5 * sin(a.y * 5.3 - a.x * 2.6 + 1.3), 12.) + .25 * smoothstep(-.4, 1., a.y);
}

// Glitzer: jede Flocke hat eine eigene Neigung und blitzt nur, wenn sie das Licht trifft
vec3 glitter(vec2 p, float scale, float density, float rainbow, vec3 tint) {
  vec3 v = voro(p * scale);
  float id = h1(v.yz + 3.7);
  if (id > density) return vec3(0);
  vec2 n = (h2(v.yz + 11.) - .5) * 2.;
  vec2 light = uTilt * 1.5 + vec2(sin(uTime * .55 + p.y * 2.2), cos(uTime * .43 + p.x * 2.6)) * .75;
  float s = exp(-dot(n - light, n - light) * 9.);
  float shape = smoothstep(.03, .12, v.x);
  vec3 c = mix(tint, pal(id * 7. + dot(n, light) * .6) * 1.5, rainbow);
  return c * (s * 6. + .05) * shape * (.4 + h1(v.yz + 5.));
}

// Blitzende Sterne mit Lichtkreuz
vec3 stars(vec2 p, float scale, float amount, vec3 tint, float drift) {
  vec3 sum = vec3(0);
  p.y += uTime * drift;
  vec2 q = p * scale, c = floor(q);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = c + vec2(i, j);
      float r = h1(g + 1.3);
      if (r > amount) continue;
      vec2 d = q - g - (.2 + .6 * h2(g + 2.));
      float ph = h1(g + 9.);
      float tw = pow(.5 + .5 * sin(uTime * (1.1 + ph * 2.2) + ph * 40. + uTilt.x * 9.), 5.) * (.35 + .65 * h1(g + 4.));
      d *= rot(.12);
      float rr = length(d) + .004;
      float core = .0022 / (rr * rr + .0009);
      float cross =
          .011 * (exp(-abs(d.x) * 7.) / (abs(d.y) * 26. + .05) + exp(-abs(d.y) * 7.) / (abs(d.x) * 26. + .05));
      float fade = smoothstep(.95, .2, rr);
      sum += (vec3(1.) * core + mix(vec3(1), tint, .55) * cross * 4. + tint * .05 * exp(-rr * 7.)) * tw * fade;
    }
  return sum;
}

vec3 metal(vec2 p, vec2 n, vec3 lo, vec3 hi) {
  float e = env(n + uTilt * 1.1 + vec2(p.x * .7, p.y * .5) + uTime * .05);
  return mix(lo, hi, clamp(e, 0., 1.)) + hi * max(e - 1., 0.) * .9;
}

// Schwebende Funken: speed > 0 steigt auf
vec3 dust(vec2 p, float speed, float amount, vec3 tint) {
  vec3 c = vec3(0);
  for (int l = 0; l < 3; l++) {
    float fl = float(l), sc = 8. + fl * 6.;
    vec2 e = vec2(p.x + sin(uTime * .8 + p.y * 6. + fl * 2.) * .025 + uTilt.x * .02 * (fl + 1.),
                  p.y + uTime * speed * (1. + fl * .4)) *
             sc;
    vec2 i = floor(e), d = fract(e) - (.25 + .5 * h2(i + fl * 17.));
    float r = h1(i + fl * 31.);
    if (r < amount)
      c += tint * .010 / (dot(d, d) + .004) * (.35 + .65 * sin(uTime * (2. + 4. * r) + r * 50.)) *
           smoothstep(.5, .1, length(d));
  }
  return max(c, 0.);
}
`
