import type { ConsentScope, ConsentStatus, PersonConsentState } from '@vereinsfunk/contracts'
import type { ConsentRecordRow } from '../routes/shared.js'
import { computeConsentRecordStatus } from './consent.js'

export const PERSON_CONSENT_COLUMNS = 'directory_person_id, scope_structured, signer_role, guardian_confirmed, valid_from, valid_until, revoked_at, superseded_by, created_at'
export type PersonConsentRow = Pick<ConsentRecordRow, 'directory_person_id' | 'scope_structured' | 'signer_role' | 'guardian_confirmed' | 'valid_from' | 'valid_until' | 'revoked_at' | 'superseded_by' | 'created_at'>

/** Diese Staende brauchen noch jemanden; "refused" nicht, denn die Person hat entschieden. */
export const OPEN_CONSENT_STATES: ReadonlySet<PersonConsentState> = new Set(['expiring', 'requested', 'missing'])

/**
 * Der eine Stand einer Person. Wie im Medien-Gate zaehlt jede Einwilligung, die heute gilt; eine neuere, die
 * noch nicht, nicht mehr oder nur fuer anderes gilt, verdeckt sie nicht.
 */
export function personConsentState(records: readonly PersonConsentRow[], person: { isMinor: boolean; hasOpenRequest: boolean; declinedAt: string | null }, now: Date): PersonConsentState {
  const live = records.filter((row) => row.superseded_by === null && row.revoked_at === null)
  // Wie evaluateConsent(): fuer Minderjaehrige zaehlt nur die Unterschrift von Erziehungsberechtigten.
  const signed = live.filter((row) => !person.isMinor || row.signer_role === 'guardian')
  const withStatus = (status: ConsentStatus) => signed.filter((row) => computeConsentRecordStatus(row, now) === status)

  const valid = withStatus('valid')
  if (valid.some(coversPhotos)) return 'allowed'
  const ending = withStatus('expiring_soon')
  const upcoming = withStatus('not_yet_valid')
  // Schliesst eine Verlaengerung nahtlos an, ist nichts mehr zu tun.
  if (ending.some((row) => coversPhotos(row) && upcoming.some((next) => coversPhotos(next) && Date.parse(next.valid_from) <= Date.parse(row.valid_until!) && endsLater(next, row)))) return 'allowed'
  if (ending.length > 0) return 'expiring'
  if (valid.length > 0) return 'limited'
  if (upcoming.length > 0) return 'not_yet_valid'

  if (person.hasOpenRequest) return 'requested'
  const latest = (dates: string[]) => Math.max(-Infinity, ...dates.map((date) => Date.parse(date)))
  const refusedAt = latest([...records.flatMap((row) => (row.superseded_by === null && row.revoked_at !== null ? [row.revoked_at] : [])), ...(person.declinedAt ? [person.declinedAt] : [])])
  return refusedAt > latest(live.map((row) => row.created_at)) ? 'refused' : 'missing'
}

function endsLater(next: PersonConsentRow, row: PersonConsentRow): boolean {
  return next.valid_until === null || Date.parse(next.valid_until) > Date.parse(row.valid_until!)
}

function coversPhotos(row: PersonConsentRow): boolean {
  // Alte Zeilen tragen einen leeren Umfang ('{}' ist der Vorgabewert der Spalte).
  const { purposes = [], mediaKinds = [] }: Partial<ConsentScope> = row.scope_structured
  return mediaKinds.includes('photo') && (purposes.includes('social_media') || purposes.includes('website'))
}
