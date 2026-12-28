import type { DataSubjectEraseResponse, DataSubjectRequest, DataSubjectRequestKind, DataSubjectRequestStatus, UpdateDataSubjectRequestRequest, RetentionDeletion, RetentionRuleKey } from '@vereinsfunk/contracts'

// Plan 062, PR 5: Anfragen und Loeschfristen in Alltagssprache.
export const REQUEST_KINDS: Record<DataSubjectRequestKind, string> = {
  access: 'Auskunft', deletion: 'Löschung', rectification: 'Berichtigung', objection: 'Widerspruch', portability: 'Datenmitnahme',
}
export const REQUEST_STATUS: Record<DataSubjectRequestStatus, string> = {
  open: 'Offen', in_progress: 'In Arbeit', completed: 'Erledigt', rejected: 'Abgelehnt', partially_completed: 'Teilweise erledigt',
}

export const isOpen = (request: DataSubjectRequest) => request.status === 'open' || request.status === 'in_progress'
export const dueDate = (request: DataSubjectRequest) => request.extendedUntil ?? request.dueAt

export function dueState(request: DataSubjectRequest, today: string): { text: string; isUrgent: boolean } {
  if (!isOpen(request)) return { text: REQUEST_STATUS[request.status], isUrgent: false }
  const days = Math.round((Date.parse(dueDate(request)) - Date.parse(today)) / 86_400_000)
  const count = (value: number) => `${value} ${value === 1 ? 'Tag' : 'Tage'}`
  if (days < 0) return { text: `seit ${days === -1 ? '1 Tag' : `${-days} Tagen`} überfällig`, isUrgent: true }
  if (days === 0) return { text: 'heute fällig', isUrgent: true }
  return { text: `noch ${count(days)}`, isUrgent: days <= 7 }
}

/** Offene zuerst, die dringendste oben. */
export const openFirst = (requests: readonly DataSubjectRequest[]) =>
  [...requests].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || dueDate(a).localeCompare(dueDate(b)))

export function nextStep(request: DataSubjectRequest): { action: 'export' | 'erase' | 'manual'; head: string; text: string } {
  const linked = request.directoryPersonId !== null
  // Das Loeschen entfernt auch die Verknuepfung; nur die Notiz weiss dann noch davon.
  if (request.kind === 'deletion' && !linked && request.resolutionNote?.startsWith(ERASED_PREFIX)) {
    return { action: 'manual', head: 'Daten sind gelöscht', text: 'Sagt der Person Bescheid. Was aufbewahrt bleibt, steht in der Notiz unter „Mehr“.' }
  }
  if (request.kind === 'deletion') {
    return linked
      ? { action: 'erase', head: 'Daten löschen', text: 'Eintrag, E-Mail-Adresse und Gesichtszuordnung werden entfernt. Nachweise, die ihr aufbewahren müsst, bleiben erhalten.' }
      : { action: 'manual', head: 'Daten löschen und antworten', text: 'Diese Anfrage ist mit keinem Eintrag verknüpft. Löscht die Daten dort, wo sie stehen, und antwortet der Person.' }
  }
  if (request.kind === 'access' || request.kind === 'portability') {
    return linked
      ? { action: 'export', head: 'Daten zusammenstellen', text: 'Vereinsfunk legt eine Datei mit allem an, was über die Person gespeichert ist.' }
      : { action: 'manual', head: 'Daten zusammenstellen und antworten', text: 'Diese Anfrage ist mit keinem Eintrag verknüpft. Stellt die Daten selbst zusammen und schickt sie der Person.' }
  }
  return { action: 'manual', head: 'Bearbeiten und antworten', text: request.kind === 'rectification' ? 'Ändert die Angaben bei der Person und antwortet ihr.' : 'Prüft den Widerspruch und antwortet der Person.' }
}

export const RETENTION_LABELS: Record<RetentionRuleKey, string> = {
  raw_media: 'Hochgeladene Fotos und Videos',
  media_derivatives: 'Zugeschnittene Fassungen',
  audit_events: 'Einträge im Änderungsprotokoll',
  expired_tokens: 'Abgelaufene Einladungen und Links',
  status_events: 'Verlauf der Beiträge',
  consent_evidence: 'Nachweise zu Einwilligungen',
  stale_exports: 'Alte Auskunftsdateien',
}

export const retentionDue = (results: readonly RetentionDeletion[]) =>
  results.filter((result) => result.entityCount > 0).map((result) => ({ label: RETENTION_LABELS[result.ruleKey], count: result.entityCount, cutoffDate: result.cutoffDate }))

/** Kalendertag ohne Zeitzonenverschiebung: die Werte sind reine Daten. */
export const germanDate = (value: string | null) => (value ? new Date(value).toLocaleDateString('de-DE', { timeZone: 'UTC' }) : 'nicht angegeben')

const ERASED_PREFIX = 'Daten gelöscht am '

export function erasureNote(note: string, retained: DataSubjectEraseResponse['retained'], today: string): string {
  const kept = retained.length ? ` Aufbewahrt: ${retained.map((item) => `${item.category} (${item.reason})`).join(', ')}.` : ''
  return [`${ERASED_PREFIX}${germanDate(today)}.${kept}`, note.trim()].filter(Boolean).join('\n').slice(0, 2000)
}

/** Eine getippte Notiz geht mit jeder Aenderung mit, sonst ueberschreibt die Antwort sie. */
export function withDraftNote(body: UpdateDataSubjectRequestRequest, draft: string, saved: string | null): UpdateDataSubjectRequestRequest {
  const note = draft.trim() || null
  return note === saved ? body : { resolutionNote: note, ...body }
}

/** Ein geleertes Datum nimmt eine bestehende Verlaengerung zurueck; ohne eine gibt es nichts zu tun. */
export function extensionChange(draft: { until: string; reason: string }, saved: string | null): UpdateDataSubjectRequestRequest | null {
  if (draft.until) return { extendedUntil: draft.until, extensionReason: draft.reason.trim() || null }
  return saved ? { extendedUntil: null, extensionReason: null } : null
}
