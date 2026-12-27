import type { IntegrationSource, IntegrationSyncConflict, IntegrationSyncRun } from '@vereinsfunk/contracts'
import type { Permission } from '@vereinsfunk/authorization'

// Plan 062, PR 4: die Leitung waehlt, was sie uebernehmen moechte; Weg und Bereich ergeben sich.
export const SOURCE_KINDS = [
  { key: 'fixtures', label: 'Spielplan', permission: 'fixture.manage' },
  { key: 'events', label: 'Termine', permission: 'event.manage' },
  { key: 'people', label: 'Mitglieder', permission: null },
] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]['key']

export const usesLink = (kind: SourceKind) => kind !== 'people'

export interface MappingRow { column: string; field: string }

export const MAPPING_TARGETS = [
  { value: 'firstName', label: 'Vorname' },
  { value: 'lastName', label: 'Nachname' },
  { value: 'birthYear', label: 'Geburtsjahr' },
  { value: 'departmentName', label: 'Abteilung (Name)' },
  { value: 'teamName', label: 'Mannschaft (Name)' },
  { value: 'status', label: 'Status' },
  { value: 'joinedAt', label: 'Beitrittsdatum' },
  { value: 'leftAt', label: 'Austrittsdatum' },
  { value: 'email', label: 'E-Mail' },
]

export const toFieldMapping = (rows: readonly MappingRow[]): Record<string, string> =>
  Object.fromEntries(rows.filter((row) => row.column.trim() && row.field).map((row) => [row.column.trim(), row.field]))

export function createSourceBody(form: { kind: SourceKind; departmentId: string; ownerName: string; link: string; mapping: readonly MappingRow[] }) {
  const byLink = usesLink(form.kind)
  return {
    transport: byLink ? 'ical' as const : 'file' as const,
    providerKey: byLink ? 'ical' : 'csv',
    displayName: `${SOURCE_KINDS.find((kind) => kind.key === form.kind)!.label} ${form.ownerName}`.slice(0, 160),
    enabledDomains: [form.kind],
    ...(form.departmentId ? { departmentId: form.departmentId } : {}),
    ...(byLink ? { endpointUrl: form.link.trim() } : { fieldMapping: toFieldMapping(form.mapping) }),
  }
}

/** Fuer wen die Person diese Art anlegen darf. Ein Spielplan gehoert immer zu einer Abteilung. */
export function ownerOptions(
  kind: SourceKind,
  organization: { organizationName: string; departments: readonly { id: string; name: string }[] },
  can: (permission: Permission, departmentId?: string) => boolean,
): { value: string; label: string }[] {
  const needed = SOURCE_KINDS.find((entry) => entry.key === kind)!.permission
  const may = (departmentId?: string) => can('integration.manage', departmentId) && (!needed || can(needed, departmentId))
  return [
    ...(kind !== 'fixtures' && may() ? [{ value: '', label: organization.organizationName }] : []),
    ...organization.departments.filter((department) => may(department.id)).map((department) => ({ value: department.id, label: department.name })),
  ]
}

// Kalender-Links wurden frueher immer mit 'people' angelegt und lieferten deshalb nichts.
export const needsKind = (source: IntegrationSource) =>
  source.transport === 'ical' && !source.enabledDomains.some((domain) => domain === 'fixtures' || domain === 'events')

const dayAndMonth = (value: string, timeZone: string) => new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone }).format(new Date(value))

const WAYS: Record<string, string> = { ical: 'Kalender-Link', file: 'Datei', http: 'Veo', webhook: 'Webhook' }

export function sourceLine(source: IntegrationSource, timeZone: string): string {
  const last = source.lastSyncAt
    ? `abgerufen am ${dayAndMonth(source.lastSyncAt, timeZone)}`
    : 'noch nie abgerufen'
  return `${WAYS[source.transport]} · ${last}`
}

export function sourceState(source: IntegrationSource, openQuestions: number): string {
  if (!source.enabled) return 'Ausgeschaltet'
  if (source.lastSyncStatus === 'failed' || source.lastSyncStatus === 'aborted_loss_threshold') return 'Letzter Abruf fehlgeschlagen'
  if (!openQuestions) return ''
  return openQuestions === 1 ? 'Eine Frage offen' : `${openQuestions} Fragen offen`
}

export function runSummary(run: IntegrationSyncRun): string[] {
  return ([
    [run.createdCount, 'neu'], [run.updatedCount, 'geändert'], [run.retiredCount, 'nicht mehr da'],
    [run.conflictCount, run.conflictCount === 1 ? 'offene Frage' : 'offene Fragen'],
  ] as const).filter(([count]) => count > 0).map(([count, text]) => `${count} ${text}`)
}

// Uebersprungen sind auch alle unveraenderten Eintraege; nur diese drei schreibt "Uebernehmen".
export const hasChanges = (run: IntegrationSyncRun) => run.createdCount + run.updatedCount + run.retiredCount > 0

/** Was sich abrufen laesst. Ein Kalender-Link liefert nie Personen. */
export const syncDomains = (source: IntegrationSource) =>
  source.transport === 'ical' ? source.enabledDomains.filter((domain) => domain === 'fixtures' || domain === 'events') : source.enabledDomains

const FIELD_NAMES: Record<string, string> = { startsAt: 'Beginn', endsAt: 'Ende', kickoffAt: 'Anstoß', status: 'Ergebnis', departmentId: 'Abteilung' }

/** Die offene Frage in Alltagssprache; Feldschluessel und Pruefmeldungen der API bleiben weg. */
export function questionText({ kind, label, field, currentValue, incomingValue }: IntegrationSyncConflict): string {
  const name = `„${label}“`
  if (incomingValue === 'duplicate_external_id') return `${name} steht in der Quelle mehrfach.`
  if (kind === 'unknown_structure') return `${name} nennt eine Abteilung oder Mannschaft, die es hier nicht gibt.`
  if (kind === 'ambiguous_match') return `Zu ${name} passen mehrere Einträge.`
  if (kind === 'value_conflict') {
    return currentValue && incomingValue
      ? `${name}: in Vereinsfunk „${currentValue}“, in der Quelle „${incomingValue}“.`
      : `Zu ${name} gibt es zwei verschiedene Angaben.`
  }
  // Nur die Mannschaften liefern hier einen deutschen Grund, sonst steht dort der Rohwert oder die Pruefmeldung.
  if (field === 'name' && incomingValue) return `${name}: ${incomingValue}.`
  const what = FIELD_NAMES[field]
  return `${name} konnte nicht gelesen werden.${what ? ` Prüft die Angabe „${what}“.` : ''}`
}

/** Meldung nach einem Abruf im Hintergrund, je nach Stand des Laufs. */
export function workerOutcome(status: IntegrationSyncRun['status']): { message: string; error: string } {
  if (status === 'succeeded') return { message: 'Abgerufen.', error: '' }
  if (status === 'running') return { message: 'Der Abruf läuft noch. Das Ergebnis steht später unter „Mehr“ im Verlauf.', error: '' }
  return { message: '', error: status === 'aborted_loss_threshold' ? 'Abgebrochen: Es wäre zu viel weggefallen.' : 'Der Abruf ist fehlgeschlagen.' }
}

export const RUN_STATUS_LABELS: Record<string, string> = {
  running: 'Läuft', succeeded: 'Erfolgreich', failed: 'Fehlgeschlagen', cancelled: 'Abgebrochen',
  aborted_loss_threshold: 'Abgebrochen, zu viel wäre weggefallen',
}

const SYNC_ERRORS: Record<string, string> = {
  source_disabled: 'Diese Quelle ist ausgeschaltet.',
  source_missing_endpoint: 'Für diese Quelle fehlt der Kalender-Link.',
  source_missing_department: 'Ein Spielplan braucht eine Abteilung. Legt die Quelle für eine Abteilung neu an.',
  source_fetch_failed: 'Der Kalender-Link konnte nicht abgerufen werden.',
  endpoint_not_allowed: 'Diese Adresse dürfen wir nicht abrufen.',
  domain_not_enabled: 'Diese Quelle liefert das nicht.',
  file_too_large: 'Die Datei ist zu groß (höchstens 8 MB).',
  invalid_file: 'Die Datei konnte nicht gelesen werden.',
  sync_already_running: 'Diese Quelle wird gerade abgerufen.',
  forbidden: 'Das darfst du in dieser Gruppe nicht.',
}
export const syncErrorText = (code: string) => SYNC_ERRORS[code] ?? 'Der Abruf ist fehlgeschlagen.'
