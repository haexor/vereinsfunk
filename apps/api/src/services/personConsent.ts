import type { ConsentScope, ConsentStatus, PersonConsentState } from '@vereinsfunk/contracts'
import type { ConsentRecordRow } from '../routes/shared.js'
import { computeConsentRecordStatus } from './consent.js'

export const PERSON_CONSENT_COLUMNS = 'directory_person_id, scope_structured, signer_role, guardian_confirmed, valid_from, valid_until, revoked_at, superseded_by, created_at'
export type PersonConsentRow = Pick<ConsentRecordRow, 'directory_person_id' | 'scope_structured' | 'signer_role' | 'guardian_confirmed' | 'valid_from' | 'valid_until' | 'revoked_at' | 'superseded_by' | 'created_at'>

/** Diese Staende brauchen noch jemanden; "refused" nicht, denn die Person hat entschieden. */
export const OPEN_CONSENT_STATES: ReadonlySet<PersonConsentState> = new Set(['expiring', 'requested', 'missing'])

/**
 * Der eine Stand einer Person und die Einwilligung, aus der er sich ergibt. Wie im Medien-Gate zaehlt jede
 * Einwilligung, die heute gilt; eine neuere, die noch nicht, nicht mehr oder nur fuer anderes gilt, verdeckt sie nicht.
 */
export function personConsent<Row extends PersonConsentRow>(
  records: readonly Row[],
  person: { isMinor: boolean; hasOpenRequest: boolean; declinedAt: string | null },
  now: Date,
): { state: PersonConsentState; record: Row | null } {
  const live = records.filter(isLive).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  // Wie evaluateConsent(): fuer Minderjaehrige zaehlt nur die Unterschrift von Erziehungsberechtigten.
  const signed = live.filter((row) => !person.isMinor || row.signer_role === 'guardian')
  const withStatus = (status: ConsentStatus) => signed.filter((row) => computeConsentRecordStatus(row, now) === status)

  const valid = withStatus('valid')
  const ending = withStatus('expiring_soon')
  const upcoming = withStatus('not_yet_valid')
  // Schliesst eine Verlaengerung nahtlos an, ist nichts mehr zu tun.
  const allowed = valid.find(coversPhotos)
    ?? ending.find((row) => coversPhotos(row) && upcoming.some((next) => coversPhotos(next) && Date.parse(next.valid_from) <= Date.parse(row.valid_until!) && endsLater(next, row)))
  if (allowed) return { state: 'allowed', record: allowed }
  if (ending[0]) return { state: 'expiring', record: ending[0] }
  if (valid[0]) return { state: 'limited', record: valid[0] }
  if (upcoming[0]) return { state: 'not_yet_valid', record: upcoming[0] }

  const latest = live[0] ?? null
  if (person.hasOpenRequest) return { state: 'requested', record: latest }
  const at = (date: string | null | undefined) => (date ? Date.parse(date) : -Infinity)
  const revoked = records.filter((row) => row.superseded_by === null && row.revoked_at !== null).sort((a, b) => at(b.revoked_at) - at(a.revoked_at))[0]
  if (Math.max(at(revoked?.revoked_at), at(person.declinedAt)) <= at(latest?.created_at)) return { state: 'missing', record: latest }
  return { state: 'refused', record: revoked && at(revoked.revoked_at) >= at(person.declinedAt) ? revoked : null }
}

/** Weder abgeloest noch widerrufen; ein Widerruf beendet genau diese. */
export function isLive(row: Pick<PersonConsentRow, 'superseded_by' | 'revoked_at'>): boolean {
  return row.superseded_by === null && row.revoked_at === null
}

function endsLater(next: PersonConsentRow, row: PersonConsentRow): boolean {
  return next.valid_until === null || Date.parse(next.valid_until) > Date.parse(row.valid_until!)
}

function coversPhotos(row: PersonConsentRow): boolean {
  // Alte Zeilen tragen einen leeren Umfang ('{}' ist der Vorgabewert der Spalte).
  const { purposes = [], mediaKinds = [] }: Partial<ConsentScope> = row.scope_structured
  return mediaKinds.includes('photo') && (purposes.includes('social_media') || purposes.includes('website'))
}
