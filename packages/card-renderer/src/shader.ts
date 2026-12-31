import { COMMON } from './effects/common.js'
import type { CardEffect } from './effects/effect.js'

// Karte 1000 x 1400, ringsum Platz fuer den Lichtschein. Einheit im Shader ist die Kartenbreite.
export const MARGIN = 0.12
export const CARD_ASPECT = (1 + 2 * MARGIN) / (1.4 + 2 * MARGIN)

export const VERTEX_SHADER = /* glsl */ `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2. - 1., 0, 1);
}
`

const float = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

const HEAD = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
out vec4 outColor;
uniform float uTime;
uniform vec2 uTilt;
uniform vec3 uA, uB, uGlow;
uniform sampler2D uPerson, uText;
`

const MAIN = /* glsl */ `
// Abstand zum Kartenrand, innen negativ. Zwei Ecken sind gekappt.
float outline(vec2 p) {
  vec2 v[6] = vec2[](vec2(0, 0), vec2(.86, 0), vec2(1, .14), vec2(1, 1.4), vec2(.14, 1.4), vec2(0, 1.26));
  float d = dot(p - v[0], p - v[0]), s = 1.;
  for (int i = 0, j = 5; i < 6; j = i, i++) {
    vec2 e = v[j] - v[i], w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0., 1.);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}

// Helligkeitskurve fuer das Licht und ihre Umkehrung: So behaelt das Foto seine echten Farben.
vec3 expose(vec3 c) { return pow(1. - exp(-c * 1.55), vec3(.86)); }
vec3 unexpose(vec3 c) { return -log(1. - pow(min(c, .985), vec3(1. / .86))) / 1.55; }

float personAlpha(vec2 p) { return texture(uPerson, vec2(p.x, p.y / 1.4), 1.5).a; }

vec3 cardFace(vec2 p, float d) {
  // Der Hintergrund liegt tiefer als die Person und verschiebt sich beim Kippen staerker.
  vec3 m = material(p + uTilt * .035);
  vec3 c = m;
  // Ruhe hinter der Zahl, Licht hinter der Person.
  c *= mix(.10, 1., smoothstep(.06, .36, length((p - vec2(.15, .17)) * vec2(1., .9))));
  c += uGlow * exp(-length((p - vec2(.5, .45)) * vec2(1., .85)) * 4.5) * HAZE;
  if (SOFTEN) c *= .62 + .42 * min(c, vec3(1.6));

  // Person mit Schatten und Lichtkante.
  vec2 q = vec2(p.x - uTilt.x * .012, p.y);
  vec4 person = texture(uPerson, vec2(q.x, q.y / 1.4));
  c *= 1. - .55 * texture(uPerson, vec2(q.x - .018, (q.y - .02) / 1.4), 4.).a;
  float around = min(min(personAlpha(q - vec2(.008, 0)), personAlpha(q + vec2(.008, 0))), personAlpha(q - vec2(0, .008)));
  float rim = clamp(person.a - around, 0., 1.);
  c = mix(c, unexpose(person.rgb / max(person.a, .001)), person.a);
  c += uGlow * rim * rim * person.a * 1.1 * (.3 + env(p * 2. + uTilt * 2. + uTime * .15));

  // Dunkles Feld fuer Name und Werte, oben eine laufende Lichtlinie.
  float panel = smoothstep(.72, .93, p.y);
  c = mix(c, uA * .10 + .006 + min(m, vec3(1.4)) * .045 * PANEL_LIGHT, panel * .965);
  c += uGlow * (.0022 / (abs(p.y - .93) + .0022)) * (.25 + .9 * exp(-pow((p.x - fract(uTime * .13) * 1.6 + .3) * 5., 2.)));

  // Lichtstreifen, der ueber die Karte wandert.
  float sweep = p.x + p.y * .42 - (fract(uTime * .11) * 3.4 - .7 + uTilt.x * .5);
  c += (exp(-sweep * sweep * 160.) * .20 + exp(-pow(sweep - .11, 2.) * 1600.) * .16) * (1. - panel * .75);

  // Rahmen: abgeschraegtes Metall, innen eine feine Linie.
  float b = -d;
  vec2 e = vec2(.002, 0);
  vec2 n = normalize(vec2(outline(p + e) - outline(p - e), outline(p + e.yx) - outline(p - e.yx)) + 1e-5);
  vec3 bright = mix(uGlow, vec3(1), .35);
  if (b < .032) {
    vec2 bevel = n * cos(clamp(b / .030, 0., 1.) * PI) * 1.25 + (noise(p * 90.) - .5) * .12;
    vec3 frame = metal(p * 1.6, bevel, bright * .10, bright * 1.05) + glitter(p, 130., .35, .3, vec3(1)) * .5;
    c = mix(c, frame, smoothstep(.030, .027, b));
  }
  c *= 1. - .55 * smoothstep(.012, .0, abs(b - .034));
  return c + bright * smoothstep(.0022, .0, abs(b - .043)) * (.25 + env(n + p * 2. + uTilt * 2. + uTime * .2));
}

void main() {
  vec2 p = vec2(uv.x * (1. + 2. * MARGIN) - MARGIN, (1. - uv.y) * (1.4 + 2. * MARGIN) - MARGIN);
  float d = outline(p);

  // Sterne duerfen ueber den Rand hinaus, aber nicht ueber Gesicht, Zahl und Werte.
  vec3 star = stars(p, 4.2, .42, uGlow, .0) + stars(p + 7., 7.5, .32, uGlow, STAR_DRIFT) * .8;
  star *= STARS * 1.5 * smoothstep(.10, .24, length((p - vec2(.5, .36)) * vec2(1.1, .8)));
  star *= mix(1., .12, smoothstep(.86, .95, p.y)) * mix(.15, 1., smoothstep(.12, .26, length(p - vec2(.15, .17))));

  if (d >= 0.) {
    star *= smoothstep(.10, .0, d);
    vec3 light = uGlow * exp(-d * 26.) * .55 * (.8 + .2 * sin(uTime * 1.3)) * smoothstep(MARGIN, .05, d) + star;
    float alpha = clamp(max(light.r, max(light.g, light.b)), 0., 1.);
    outColor = vec4(min(light, alpha), alpha);
    return;
  }
  vec3 c = expose(cardFace(p, d) + star);
  vec4 text = texture(uText, vec2(p.x, p.y / 1.4));
  c = c * (1. - text.a) + text.rgb;
  float alpha = smoothstep(0., -.003, d);
  outColor = vec4(c * alpha, alpha);
}
`

/** Vollstaendiger Fragment-Shader mit genau einem Effekt, damit der Browser nur diesen uebersetzt. */
export function fragmentShader(effect: CardEffect): string {
  return `${HEAD}
const float MARGIN = ${float(MARGIN)};
const float HAZE = ${float(effect.haze)};
const bool SOFTEN = ${effect.soften};
const float STARS = ${float(effect.stars)};
const float STAR_DRIFT = ${float(effect.starDrift)};
const float PANEL_LIGHT = ${float(effect.panelLight)};
${COMMON}${effect.glsl}${MAIN}`
}
