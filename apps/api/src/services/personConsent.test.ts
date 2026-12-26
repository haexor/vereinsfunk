import type { ConsentScope } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { personConsent, type PersonConsentRow } from './personConsent.js'

const now = new Date('2026-12-26T12:00:00Z')
const photos: ConsentScope = { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null }
const consent = (over: Partial<PersonConsentRow> = {}): PersonConsentRow => ({
  directory_person_id: 'p', scope_structured: photos, signer_role: 'self', guardian_confirmed: false, valid_from: '2026-01-01T00:00:00Z', valid_until: null,
  revoked_at: null, superseded_by: null, created_at: '2026-01-01T00:00:00Z', ...over,
})
const state = (records: PersonConsentRow[], options: { isMinor?: boolean; hasOpenRequest?: boolean; declinedAt?: string } = {}) =>
  personConsent(records, { isMinor: false, hasOpenRequest: false, declinedAt: null, ...options }, now).state

describe('personConsent', () => {
  it.each<[string, PersonConsentRow[], string]>([
    ['nothing stored', [], 'missing'],
    ['valid for social media', [consent()], 'allowed'],
    ['valid for the website', [consent({ scope_structured: { ...photos, purposes: ['website'] } })], 'allowed'],
    ['valid for print only', [consent({ scope_structured: { ...photos, purposes: ['print'] } })], 'limited'],
    ['valid for videos only', [consent({ scope_structured: { ...photos, mediaKinds: ['video'] } })], 'limited'],
    // Die Spalte steht bei alten Zeilen auf '{}'; eine davon darf nicht die ganze Liste sprengen.
    ['valid without a stored scope', [consent({ scope_structured: {} as ConsentScope })], 'limited'],
    ['ends soon', [consent({ valid_until: '2027-01-10T00:00:00Z' })], 'expiring'],
    ['ended', [consent({ valid_until: '2026-12-01T00:00:00Z' })], 'missing'],
    ['starts later', [consent({ valid_from: '2027-02-01T00:00:00Z' })], 'not_yet_valid'],
    ['guardian not confirmed', [consent({ signer_role: 'guardian' })], 'missing'],
    ['revoked', [consent({ revoked_at: '2026-12-01T00:00:00Z' })], 'refused'],
    ['replaced only', [consent({ superseded_by: 'x' })], 'missing'],
  ])('has one state: %s', (_name, records, expected) => {
    expect(state(records)).toBe(expected)
  })

  it('takes the newest consent that is neither replaced nor revoked', () => {
    const older = consent({ created_at: '2026-01-01T00:00:00Z', scope_structured: { ...photos, purposes: ['print'] } })
    const newer = consent({ created_at: '2026-06-01T00:00:00Z' })
    const revoked = consent({ created_at: '2026-07-01T00:00:00Z', revoked_at: '2026-08-01T00:00:00Z' })

    expect(state([older, newer])).toBe('allowed')
    expect(state([newer, older])).toBe('allowed')
    expect(state([older, revoked])).toBe('limited')
  })

  // Das Medien-Gate nimmt jede gueltige Einwilligung an, nicht nur die juengste.
  it('does not let a newer record hide a consent that is valid today', () => {
    const valid = consent({ signer_role: 'guardian', guardian_confirmed: true })
    const newer = (over: Partial<PersonConsentRow>) => consent({ created_at: '2026-12-01T00:00:00Z', signer_role: 'guardian', guardian_confirmed: true, ...over })

    expect(state([valid, newer({ valid_from: '2027-02-01T00:00:00Z' })])).toBe('allowed')
    expect(state([valid, newer({ valid_until: '2026-12-10T00:00:00Z' })])).toBe('allowed')
    expect(state([valid, newer({ scope_structured: { ...photos, purposes: ['print'] } })])).toBe('allowed')
    expect(state([valid, newer({ signer_role: 'self' })], { isMinor: true })).toBe('allowed')
  })

  it('does not ask for a renewal that is already there', () => {
    const ending = consent({ valid_until: '2027-01-10T00:00:00Z' })

    expect(state([ending, consent({ created_at: '2026-12-01T00:00:00Z', valid_from: '2027-01-09T00:00:00Z' })])).toBe('allowed')
    expect(state([ending, consent({ created_at: '2026-12-01T00:00:00Z', valid_from: '2027-03-01T00:00:00Z' })])).toBe('expiring')
    // Endet die neue am selben Tag, verlaengert sie nichts.
    expect(state([ending, consent({ created_at: '2026-12-01T00:00:00Z', valid_from: '2027-01-09T00:00:00Z', valid_until: '2027-01-10T00:00:00Z' })])).toBe('expiring')
  })

  it('takes a declined request as a decision until something newer arrives', () => {
    const declinedAt = '2026-09-01T00:00:00Z'

    expect(state([], { declinedAt })).toBe('refused')
    expect(state([], { declinedAt, hasOpenRequest: true })).toBe('requested')
    expect(state([consent()], { declinedAt })).toBe('allowed')
    expect(state([consent({ created_at: '2026-10-01T00:00:00Z', valid_until: '2026-12-01T00:00:00Z' })], { declinedAt })).toBe('missing')
  })

  it('keeps a refusal after an ended consent, but not before a newer one', () => {
    const ended = (created: string) => consent({ created_at: created, valid_until: '2026-12-01T00:00:00Z' })
    const revoked = consent({ created_at: '2026-07-01T00:00:00Z', revoked_at: '2026-08-01T00:00:00Z' })

    expect(state([ended('2026-01-01T00:00:00Z'), revoked])).toBe('refused')
    expect(state([ended('2026-09-01T00:00:00Z'), revoked])).toBe('missing')
    // Es zaehlt der Tag des Widerrufs, nicht der der Einwilligung.
    expect(state([ended('2026-07-15T00:00:00Z'), revoked])).toBe('refused')
  })

  it('shows an open request only without a usable consent', () => {
    expect(state([], { hasOpenRequest: true })).toBe('requested')
    expect(state([consent({ revoked_at: '2026-12-01T00:00:00Z' })], { hasOpenRequest: true })).toBe('requested')
    expect(state([consent()], { hasOpenRequest: true })).toBe('allowed')
    expect(state([consent({ valid_until: '2027-01-10T00:00:00Z' })], { hasOpenRequest: true })).toBe('expiring')
  })

  // Das Medien-Gate lehnt sie ab (evaluateConsent: guardian_missing); die Liste darf nichts anderes behaupten.
  it('does not accept the own signature of a minor', () => {
    expect(state([consent()], { isMinor: true })).toBe('missing')
    expect(state([consent({ signer_role: 'guardian', guardian_confirmed: true })], { isMinor: true })).toBe('allowed')
  })

  it('names the record behind the state', () => {
    const decide = (records: PersonConsentRow[]) => personConsent(records, { isMinor: false, hasOpenRequest: false, declinedAt: null }, now).record
    const valid = consent(), ended = consent({ valid_until: '2026-12-01T00:00:00Z', created_at: '2026-06-01T00:00:00Z' }), revoked = consent({ revoked_at: '2026-12-02T00:00:00Z' })

    expect(decide([ended, valid])).toBe(valid)
    expect(decide([ended])).toBe(ended)
    expect(decide([ended, revoked])).toBe(revoked)
    expect(decide([])).toBeNull()
  })
})
