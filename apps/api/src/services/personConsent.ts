import type { ConsentScope, PersonConsentState } from '@vereinsfunk/contracts'
import type { ConsentRecordRow } from '../routes/shared.js'
import { computeConsentRecordStatus } from './consent.js'

export const PERSON_CONSENT_COLUMNS = 'directory_person_id, scope_structured, signer_role, guardian_confirmed, valid_from, valid_until, revoked_at, superseded_by, created_at'
export type PersonConsentRow = Pick<ConsentRecordRow, 'directory_person_id' | 'scope_structured' | 'signer_role' | 'guardian_confirmed' | 'valid_from' | 'valid_until' | 'revoked_at' | 'superseded_by' | 'created_at'>

/** Diese Staende brauchen noch jemanden; "refused" nicht, denn die Person hat entschieden. */
export const OPEN_CONSENT_STATES: ReadonlySet<PersonConsentState> = new Set(['expiring', 'requested', 'missing'])

/** Der eine Stand einer Person. Massgeblich ist die juengste Einwilligung, die weder abgeloest noch widerrufen ist. */
export function personConsentState(records: readonly PersonConsentRow[], person: { isMinor: boolean; hasOpenRequest: boolean }, now: Date): PersonConsentState {
  const newest = (rows: PersonConsentRow[]) => rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
  const current = newest(records.filter((row) => row.superseded_by === null && row.revoked_at === null))
  const revoked = newest(records.filter((row) => row.superseded_by === null && row.revoked_at !== null))

  // Wie evaluateConsent(): fuer Minderjaehrige zaehlt nur die Unterschrift von Erziehungsberechtigten.
  if (current && !(person.isMinor && current.signer_role !== 'guardian')) {
    const status = computeConsentRecordStatus(current, now)
    if (status === 'expiring_soon') return 'expiring'
    if (status === 'not_yet_valid') return 'not_yet_valid'
    if (status === 'valid') {
      // Alte Zeilen tragen einen leeren Umfang ('{}' ist der Vorgabewert der Spalte).
      const { purposes = [], mediaKinds = [] }: Partial<ConsentScope> = current.scope_structured
      return mediaKinds.includes('photo') && (purposes.includes('social_media') || purposes.includes('website')) ? 'allowed' : 'limited'
    }
  }
  if (person.hasOpenRequest) return 'requested'
  return revoked && (!current || Date.parse(revoked.created_at) > Date.parse(current.created_at)) ? 'refused' : 'missing'
}
