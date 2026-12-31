// Folienglanz, Glitzer und Funkeln. Nur Flaechen und Verlaeufe: SVG-Filter zeichnen nicht alle Browser im
// PNG so wie in der Vorschau. Die Verteilung ist fest, damit eine Karte immer gleich aussieht.

export interface EffectLevel {
  // Deckkraft der Folienfacetten und des Regenbogenschimmers, 0 bis 1.
  foil: number
  rainbow: number
  shades: readonly string[]
  // Anzahl.
  glitter: number
  sparkles: number
}

const RAINBOW = ['#ff5f9e', '#ffd166', '#7dffb0', '#5fd4ff', '#b48cff']
// Auf Gold nur warme Toene, sonst wird es gruen.
const SUNSET = ['#fff6c9', '#ff9d5c', '#fff1a8', '#ff7fa0', '#ffd257']

export const EFFECTS = {
  bronze: { foil: 0.5, rainbow: 0, shades: RAINBOW, glitter: 120, sparkles: 4 },
  silver: { foil: 0.9, rainbow: 0.22, shades: RAINBOW, glitter: 220, sparkles: 8 },
  gold: { foil: 1, rainbow: 0.26, shades: SUNSET, glitter: 380, sparkles: 14 },
  occasion: { foil: 0.55, rainbow: 0.2, shades: RAINBOW, glitter: 340, sparkles: 12 },
  role: { foil: 0.35, rainbow: 0, shades: RAINBOW, glitter: 120, sparkles: 4 },
} satisfies Record<string, EffectLevel>

const FOIL_COLUMNS = 7
const FOIL_ROWS = 6
const PHOTO_HEIGHT = 900

/** Feste Folge von Zahlen zwischen 0 und 1 (mulberry32). */
function sequence(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const seedOf = (key: string) => [...key].reduce((sum, character) => sum * 31 + character.charCodeAt(0), 7) | 0

/** Formen gleicher Deckkraft in einem Pfad; das haelt das SVG klein. */
function layers(shapes: readonly { path: string; opacity: number }[], fill: string): string {
  const byOpacity = new Map<string, string[]>()
  for (const { path, opacity } of shapes) {
    const key = opacity.toFixed(2)
    byOpacity.set(key, [...(byOpacity.get(key) ?? []), path])
  }
  return [...byOpacity].map(([opacity, paths]) => `<path fill="${fill}" opacity="${opacity}" d="${paths.join('')}"/>`).join('')
}

/** Geknickte Folie: ein verzogenes Raster aus Dreiecken, die das Licht verschieden stark spiegeln. */
function foil(next: () => number, strength: number): string {
  const width = 1000 / FOIL_COLUMNS
  const height = PHOTO_HEIGHT / FOIL_ROWS
  const points = Array.from({ length: FOIL_ROWS + 1 }, (_, row) =>
    Array.from({ length: FOIL_COLUMNS + 1 }, (_, column) => {
      const shift = (edge: boolean, size: number) => (edge ? 0 : (next() - 0.5) * size * 0.9)
      return `${Math.round(column * width + shift(column === 0 || column === FOIL_COLUMNS, width))} ${Math.round(row * height + shift(row === 0 || row === FOIL_ROWS, height))}`
    }))
  const light = () => Math.round(next() ** 2 * 6) * 0.05 * strength
  const shapes = points.slice(0, -1).flatMap((line, row) =>
    line.slice(0, -1).flatMap((point, column) => {
      const [right, below, across] = [line[column + 1]!, points[row + 1]![column]!, points[row + 1]![column + 1]!]
      return [{ path: `M${point}L${right}L${below}Z`, opacity: light() }, { path: `M${right}L${across}L${below}Z`, opacity: light() }]
    }))
  return layers(shapes.filter((shape) => shape.opacity > 0), '#ffffff')
}

/** Kleine Rauten, zur Trennlinie hin dichter. */
function glitter(next: () => number, count: number, tint: string): string {
  const flakes = Array.from({ length: count }, () => {
    const size = 2 + Math.round(next() ** 3 * 9)
    const x = Math.round(next() * 1000)
    const y = Math.round(next() ** 0.55 * PHOTO_HEIGHT)
    return { path: `M${x} ${y - size}l${size} ${size}l-${size} ${size}l-${size} -${size}z`, opacity: 0.35 + Math.floor(next() * 4) * 0.2 }
  })
  const half = Math.floor(count / 2)
  return layers(flakes.slice(0, half), '#ffffff') + layers(flakes.slice(half), tint)
}

/** Vierzackiger Stern mit Schein. Das Gesicht in der Mitte bleibt frei. */
function sparkles(next: () => number, count: number, id: string): string {
  let drawn = ''
  for (let index = 0; index < count; index += 1) {
    // Abwechselnd links und rechts, je Seite von oben nach unten verteilt, damit sie nicht klumpen.
    const step = 520 / Math.ceil(count / 2)
    const x = Math.round((index % 2 === 0 ? 50 : 740) + next() * 210)
    const y = Math.round(335 + (Math.floor(index / 2) + 0.15 + next() * 0.7) * step)
    const r = Math.round(18 + next() ** 2 * 60)
    drawn += `<g data-part="sparkle"><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}-halo)"/>`
      + `<path fill="#ffffff" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/></g>`
  }
  return drawn
}

export interface CardEffects { defs: string; behind: string; front: string; edge: string }

/** behind liegt hinter der Person, front davor, edge als Rand ueber allem ausser der Schrift. */
export function cardEffects(key: string, id: string, level: EffectLevel, tint: string, outline: string): CardEffects {
  const next = sequence(seedOf(key))
  const stops = level.shades.map((shade, index) => `<stop offset="${(0.1 + index * 0.2).toFixed(1)}" stop-color="${shade}"/>`).join('')
  const defs = `<radialGradient id="${id}-halo"><stop stop-color="#ffffff" stop-opacity="0.75"/><stop offset="0.35" stop-color="${tint}" stop-opacity="0.35"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>`
    + `<radialGradient id="${id}-glow"><stop stop-color="#ffffff" stop-opacity="0.6"/><stop offset="0.45" stop-color="${tint}" stop-opacity="0.32"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="${id}-rainbow" x1="0" y1="0" x2="1" y2="0.7">${stops}</linearGradient>`
    + `<linearGradient id="${id}-gloss" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.2"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>`
    + `<linearGradient id="${id}-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset="0.2" stop-color="${tint}"/><stop offset="0.42" stop-color="#ffffff"/><stop offset="0.6" stop-color="${tint}" stop-opacity="0.55"/><stop offset="0.82" stop-color="#ffffff"/><stop offset="1" stop-color="${tint}"/></linearGradient>`
  const rainbow = level.rainbow > 0 ? `<rect width="1000" height="${PHOTO_HEIGHT}" fill="url(#${id}-rainbow)" opacity="${level.rainbow}"/>` : ''
  return {
    defs,
    behind: rainbow + foil(next, level.foil) + `<circle cx="500" cy="470" r="470" fill="url(#${id}-glow)"/>` + glitter(next, level.glitter, tint),
    front: `<path fill="url(#${id}-gloss)" d="M700 0H860L560 ${PHOTO_HEIGHT}H400Z"/>` + sparkles(next, level.sparkles, id),
    edge: `<path d="${outline}" fill="none" stroke="url(#${id}-edge)" stroke-width="26"/>`,
  }
}
