import type { PlayerboardSettingsValues, ScopeLevel, ScopePlayerboardSettings } from '@vereinsfunk/contracts'
import { resolvePlayerboardSettings } from '@vereinsfunk/domain'

// Paket 052, PR 3: Zustaende der Einstellungsseite, Muster GroupRules.vue.

// Nur verschaerfbare Erlaubnisse: hier verboten (eigener Wert false), oben verboten (wirksam false
// ohne eigenes Verbot -> hier wirkungslos, deshalb gesperrt) oder erlaubt.
export type RestrictionState = 'allowed' | 'restricted' | 'locked'

/** Unterscheidet ein eigenes Verbot von einer geerbten Sperre oder einer wirksamen Erlaubnis. */
export function restrictionState(entry: ScopePlayerboardSettings, field: 'teamCategoriesAllowed' | 'publicSharingAllowed'): RestrictionState {
  if (entry.own[field] === false) return 'restricted'
  return entry.effective[field] ? 'allowed' : 'locked'
}

// Nur die geaenderten Felder gehen an PUT /v1/playerboard/settings.
export function settingsPatch(own: PlayerboardSettingsValues, draft: PlayerboardSettingsValues): Partial<PlayerboardSettingsValues> {
  const patch: Partial<PlayerboardSettingsValues> = {}
  for (const field of Object.keys(draft) as (keyof PlayerboardSettingsValues)[]) {
    const before = own[field]
    const after = draft[field]
    const same = Array.isArray(before) && Array.isArray(after)
      ? before.length === after.length && [...before].sort().join() === [...after].sort().join()
      : before === after
    if (!same) Object.assign(patch, { [field]: after })
  }
  return patch
}

// Plan 063, Paket 4: was auf einer Ebene ohne eigenen Wert gilt und woher es kommt.
export interface InheritedSetting<T> {
  value: T | null
  source: ScopeLevel | null
  locked: boolean
  lockedBy: ScopeLevel | null
}

/** Loest ein Feld ueber die Ebenen oberhalb auf, als haette die Ebene selbst keinen Wert. */
export function inheritedSetting<Field extends 'seasonStart' | 'statsVisibility'>(
  entries: readonly ScopePlayerboardSettings[],
  entry: ScopePlayerboardSettings,
  field: Field,
): InheritedSetting<NonNullable<PlayerboardSettingsValues[Field]>> {
  const target = { ...entry.own, [field]: null }
  const organization = entries.find((item) => item.scope === 'organization')?.own
  const department = entries.find((item) => item.scope === 'department' && item.scopeId === entry.departmentId)?.own
  const resolved = resolvePlayerboardSettings({
    organization: entry.scope === 'organization' ? target : organization,
    department: entry.scope === 'department' ? target : department,
    team: entry.scope === 'team' ? target : null,
  }, entry.scope)
  const source = resolved.sources[field]
  return {
    // Ohne Quelle gilt kein gesetzter Wert; die Sichtbarkeit traegt dann nur den Standard.
    value: (source ? resolved[field] : null) as NonNullable<PlayerboardSettingsValues[Field]> | null,
    source,
    locked: resolved.locked[field],
    lockedBy: resolved.lockedBy[field],
  }
}

/** Ein Satz je Einstellung: hier festgelegt, von oben uebernommen oder verbindlich vorgegeben. */
export function settingSentence(setting: { own: string | null; inherited: InheritedSetting<string>; fallback: string }): string {
  const { own, inherited, fallback } = setting
  const fromClub = inherited.source === 'organization'
  if (inherited.locked) return `${inherited.lockedBy === 'organization' ? 'Vom Verein' : 'Von der Abteilung'} festgelegt: ${inherited.value}`
  if (own !== null) return `Hier festgelegt: ${own}`
  return inherited.source ? `${fromClub ? 'Wie im Verein' : 'Wie in der Abteilung'}: ${inherited.value}` : fallback
}

/** Wofuer die Seite gilt: Kategorien und Einstellungen folgen der Auswahl oben. */
export function levelSentence(scope: ScopeLevel, name: string): string {
  if (scope === 'team') return `Gilt für die Mannschaft ${name}. Für die Abteilung oder den Verein oben umschalten.`
  if (scope === 'department') return `Gilt für die Abteilung ${name} und ihre Mannschaften. Für den Verein oder eine Mannschaft oben umschalten.`
  return 'Gilt für den ganzen Verein. Für eine Abteilung oder Mannschaft oben umschalten.'
}

/** Was von der Mannschaft ohne Anmeldung zu sehen ist. */
export function publicPageSentence(values: PlayerboardSettingsValues): string {
  const shown = [
    values.publicPointsEnabled && 'Rangliste',
    values.publicTrainingsEnabled && 'Trainings',
    values.publicPhotosEnabled && 'Fotos',
    values.publicVeoStatsEnabled && 'Spiele',
  ].filter(Boolean)
  return shown.length ? `An: ${shown.join(', ')}` : 'Aus. Ohne Anmeldung sieht niemand etwas.'
}

// Vorschlag fuer die Adresse der oeffentlichen Seite aus dem Mannschaftsnamen ("U13 Mädchen" ->
// "u13-maedchen"), passend zu PublicSlugSchema.
export function suggestPublicSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}
