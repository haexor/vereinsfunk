import { suggestRating } from '@vereinsfunk/card-renderer'
import { ROLE_CARD_TYPES, cardContentSchemaFor, type Card, type CardContent, type CardPhotoPlacement, type CardType, type PlayerPosition } from '@vereinsfunk/contracts'
import { ApiRequestError } from './apiClient'

// specs/012: was auf einer Karte steht, ohne Netz und ohne Vue.

export const cardTypeLabels: Readonly<Record<CardType, string>> = {
  player: 'Spieler',
  new_signing: 'Neuzugang',
  man_of_match: 'Spieler des Spiels',
  top_scorer: 'Torschützenkönig',
  jubilee: 'Jubiläum',
  season_end: 'Saisonabschluss',
  coach: 'Trainer',
  staff: 'Betreuer',
}

export const positionLabels: Readonly<Record<PlayerPosition, string>> = {
  TW: 'Torwart',
  IV: 'Innenverteidigung',
  LV: 'Linke Verteidigung',
  RV: 'Rechte Verteidigung',
  LAV: 'Linke Außenverteidigung',
  RAV: 'Rechte Außenverteidigung',
  ZDM: 'Defensives Mittelfeld',
  ZM: 'Zentrales Mittelfeld',
  LM: 'Linkes Mittelfeld',
  RM: 'Rechtes Mittelfeld',
  ZOM: 'Offensives Mittelfeld',
  LF: 'Linker Flügel',
  RF: 'Rechter Flügel',
  MS: 'Mittelsturm',
  ST: 'Sturm',
}

/** Beispiel fuer die Zeile zum Anlass. */
export const occasionExamples: Readonly<Partial<Record<CardType, string>>> = {
  new_signing: 'Saison 2026/27',
  man_of_match: '3:1 gegen SV Nordstadt',
  top_scorer: '27 Tore',
  jubilee: '100 Spiele',
  season_end: 'Saison 2026/27',
}

export const isRoleCard = (type: CardType): boolean => (ROLE_CARD_TYPES as readonly CardType[]).includes(type)

/** Woran man Karten einer Person unterscheidet: Typ und, falls angegeben, Anlass oder Funktion. */
export function cardTitle(type: CardType, content: CardContent): string {
  const label = cardTypeLabels[type]
  const extra = isRoleCard(type) ? content.roleTitle : content.occasionLine
  return extra && extra !== label ? `${label} · ${extra}` : label
}

/** Jedes Wort der Suche kommt im Vor- oder Nachnamen vor. */
export function matchingPeople<T extends { firstName: string; lastName: string }>(people: readonly T[], query: string): T[] {
  const words = query.toLocaleLowerCase('de').split(/\s+/).filter(Boolean)
  return people.filter((person) => {
    const name = `${person.firstName} ${person.lastName}`.toLocaleLowerCase('de')
    return words.every((word) => name.includes(word))
  })
}

/** Erster Inhalt einer neuen Karte. Werte und Foto kommen von der juengsten Karte der Person, die sie hat. */
export function startContent(type: CardType, person: { firstName: string; lastName: string }, cards: readonly Card[]): CardContent {
  const drafts = cards.flatMap((card) => (card.draft ? [card.draft.content] : []))
  const shared = {
    name: drafts[0]?.name ?? `${person.firstName} ${person.lastName}`.slice(0, 40).trim(),
    photo: drafts.find((draft) => draft.photo)?.photo ?? null,
    frameId: null,
  }
  if (isRoleCard(type)) return { ...shared, roleTitle: cardTypeLabels[type] }
  const played = drafts.find((draft) => draft.position)
  return withSuggestion({
    ...shared,
    position: played?.position ?? 'ZM',
    attributes: played?.attributes ?? [60, 60, 60, 60, 60, 60],
    rating: played?.rating ?? { value: 60, manual: false },
  })
}

function withSuggestion(content: CardContent): CardContent {
  const { position, attributes, rating } = content
  // Aus einer falschen Eingabe entsteht kein Vorschlag, der alte bleibt stehen.
  if (!position || !rating || rating.manual || !attributes?.every((value) => value >= 1 && value <= 99)) return content
  return { ...content, rating: { value: suggestRating(position, attributes), manual: false } }
}

export const withPosition = (content: CardContent, position: PlayerPosition): CardContent => withSuggestion({ ...content, position })

export const withValue = (content: CardContent, index: number, value: number): CardContent =>
  withSuggestion({ ...content, attributes: content.attributes?.map((current, position) => (position === index ? value : current)) ?? [] })

/** Gesamtwert von Hand; null kehrt zum Vorschlag zurueck. */
export const withRating = (content: CardContent, value: number | null): CardContent =>
  withSuggestion({ ...content, rating: value === null ? { value: content.rating?.value ?? 60, manual: false } : { value, manual: true } })

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, Math.round(value)))

export const movePhoto = (photo: CardPhotoPlacement, x: number, y: number): CardPhotoPlacement => ({ ...photo, x: clamp(photo.x + x, 1000), y: clamp(photo.y + y, 1400) })

const problems: Readonly<Record<string, string>> = {
  name: 'Bitte trage einen Namen ein.',
  attributes: 'Bitte trage eine Zahl von 1 bis 99 ein.',
  rating: 'Bitte trage eine Zahl von 1 bis 99 ein.',
  roleTitle: 'Bitte trage eine Funktion ein.',
  since: 'Bitte trage ein Jahr ab 1900 ein.',
}

/** Fehlertext je Feld, Werte als `attributes.<Stelle>`. Leer heisst: kann gespeichert werden. */
export function cardProblems(type: CardType, content: CardContent): Record<string, string> {
  const result = cardContentSchemaFor(type).safeParse(content)
  if (result.success) return {}
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), problems[String(issue.path[0])] ?? 'Diese Angabe passt nicht.']))
}

const comparable = (value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).filter(([, entry]) => entry !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, entry]) => [key, comparable(entry)]) : value

export const sameContent = (a: CardContent, b: CardContent): boolean => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b))

/** Stand einer Karte in einem Wort fuer alle, die sie bearbeiten. */
export function draftNote(card: Card): string {
  const version = card.versions[0]
  if (!version) return 'Entwurf'
  return card.draft && !sameContent(card.draft.content, version.content) ? `Version ${version.number}, seitdem geändert` : `Version ${version.number}`
}

const LETTERS: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ł: 'l', ø: 'o', đ: 'd', ı: 'i' }
const slug = (text: string) =>
  text.toLowerCase().replace(/[äöüßłøđı]/g, (letter) => LETTERS[letter]!).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const cardFileName = (type: CardType, name: string, extension: 'png' | 'mp4'): string =>
  `${['karte', slug(cardTypeLabels[type]), slug(name)].filter(Boolean).join('-')}.${extension}`

const messages: Readonly<Record<string, string>> = {
  forbidden: 'Dafür fehlt dir in dieser Mannschaft die Berechtigung.',
  not_found: 'Diese Karte gibt es nicht mehr.',
  module_disabled: 'Der Card Creator ist hier nicht aktiviert.',
  person_left: 'Diese Person ist ausgetreten. Ihre Karten lassen sich nicht mehr ändern.',
  person_not_in_team: 'Diese Person gehört nicht mehr zur Mannschaft. Ordne sie ihr zuerst unter „Mitglieder“ wieder zu.',
  draft_conflict: 'Jemand anderes hat diese Karte gerade geändert.',
  consent_missing: 'Für diese Person liegt keine gültige Einwilligung für Fotos vor.',
  photo_not_found: 'Dieses Foto gibt es nicht mehr. Wähle ein anderes.',
  photo_limit_reached: 'Alle fünf Fotos dieser Person sind auf Karten in Gebrauch, vielleicht auch in einer anderen Mannschaft. Frei wird eines erst, wenn kein Entwurf und keine gespeicherte Version es mehr zeigt.',
  storage_limit_reached: 'Der Speicherplatz des Vereins ist aufgebraucht. Lösche alte Medien oder erweitere den Tarif.',
  invalid_photo: 'Dieses Bild lässt sich nicht verwenden. Nimm ein JPG oder PNG.',
  frame_not_found: 'Diesen Rahmen gibt es nicht mehr.',
}

/** Klartext fuer bekannte Fehlercodes, sonst die Ersatzmeldung der Seite. */
export function cardErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError ? (messages[error.code] ?? fallback) : fallback
}
