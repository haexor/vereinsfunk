import type { PersonListItem, PersonRecord } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { consentActions, consentSummary, hasLaterOpenPerson, nextOpenPerson, paperRequest, startValues, submitProblem, type ConsentFormValues } from './personConsent'

type Consent = NonNullable<PersonRecord['consent']>
type Stored = NonNullable<Consent['record']>
const stored = (over: Partial<Stored> = {}): Stored => ({
  id: 'consent-1', origin: 'paper', signedAt: '2026-09-01', signerName: 'Eva Muster', signerRole: 'guardian', guardianConfirmed: true,
  validFrom: '2026-09-01T00:00:00+02:00', validUntil: null, revokedAt: null,
  scopeStructured: { purposes: ['social_media'], platforms: ['instagram'], mediaKinds: ['photo', 'video'], contexts: ['training'], namingAllowed: true, departmentIds: null }, ...over,
})
const consent = (over: Partial<Consent> = {}): Consent => ({ state: 'missing', record: null, liveRecordIds: [], openRequest: null, canManage: true, ...over })
const child = { id: 'person-1', organizationId: 'org-1', assignments: [{ id: 'a-1', departmentId: 'dep-1', teamId: null }], isMinor: true, email: 'kind@example.org' }
const adult = { ...child, isMinor: false, email: 'jo@example.org' }
const values = (over: Partial<ConsentFormValues> = {}): ConsentFormValues => ({
  purposes: ['website'], mediaKinds: ['photo'], namingAllowed: false, signedAt: '2026-11-01', guardianConfirmed: true, recipientEmail: '', file: null, ...over,
})

describe('consentSummary', () => {
  it.each([
    ['allowed', stored(), 'Darf gezeigt werden', 'Gilt für Social Media: Fotos und Videos, mit Namen. Unterschrieben am 1.9.2026.'],
    ['limited', stored({ scopeStructured: { purposes: ['print', 'internal'], mediaKinds: ['photo'], namingAllowed: false } }), 'Darf nur eingeschränkt gezeigt werden', 'Gilt für Printmaterial und Intern: Fotos, ohne Namen. Unterschrieben am 1.9.2026.'],
    ['expiring', stored({ validUntil: '2027-01-10T12:00:00Z' }), 'Einwilligung läuft am 10.1.2027 ab', 'Gilt für Social Media: Fotos und Videos, mit Namen. Unterschrieben am 1.9.2026.'],
    ['not_yet_valid', stored({ validFrom: '2027-02-01T12:00:00Z' }), 'Einwilligung gilt ab 1.2.2027', 'Gilt für Social Media: Fotos und Videos, mit Namen. Unterschrieben am 1.9.2026.'],
    ['missing', null, 'Einwilligung fehlt', 'Fotos bleiben intern, bis die Eltern zugestimmt haben.'],
    ['missing', stored({ validUntil: '2026-10-01T12:00:00Z' }), 'Einwilligung fehlt', 'Die letzte ist am 1.10.2026 abgelaufen.'],
    ['missing', stored({ signerRole: 'self' }), 'Einwilligung fehlt', 'Bei Minderjährigen zählt nur die Unterschrift der Eltern.'],
    ['missing', stored({ guardianConfirmed: false }), 'Einwilligung fehlt', 'Bei der letzten ist nicht bestätigt, dass die Eltern unterschrieben haben.'],
    ['refused', stored({ revokedAt: '2026-12-02T12:00:00Z' }), 'Darf nicht gezeigt werden', 'Widerrufen am 2.12.2026.'],
    ['refused', null, 'Darf nicht gezeigt werden', 'Die Anfrage wurde abgelehnt.'],
  ] as const)('says in words: %s', (state, record, title, text) => {
    expect(consentSummary(consent({ state, record }), child, new Date('2026-12-26T12:00:00Z'))).toEqual({ title, text })
  })

  it('names the address of an open request only when it is known', () => {
    const openRequest = { recipientEmail: 'eltern@example.org', lastSentAt: '2026-12-20T12:00:00Z', expiresAt: '2027-01-03T12:00:00Z' } as Consent['openRequest']
    expect(consentSummary(consent({ state: 'requested', openRequest }), child, new Date()).text).toBe('Geschickt an eltern@example.org am 20.12.2026. Der Link gilt bis 3.1.2027.')
    expect(consentSummary(consent({ state: 'requested' }), child, new Date()).text).toBe('Fotos bleiben intern, bis die Eltern zugestimmt haben.')
  })

  it('mentions an open request next to a consent that still applies', () => {
    const openRequest = { recipientEmail: 'eltern@example.org', lastSentAt: '2026-12-20T12:00:00Z', expiresAt: '2027-01-03T12:00:00Z' } as Consent['openRequest']
    expect(consentSummary(consent({ state: 'expiring', record: stored(), openRequest }), child, new Date()).text)
      .toBe('Gilt für Social Media: Fotos und Videos, mit Namen. Unterschrieben am 1.9.2026. Neue Anfrage geschickt an eltern@example.org am 20.12.2026. Der Link gilt bis 3.1.2027.')
  })

  it('does not call an adult a child', () => {
    expect(consentSummary(consent(), adult, new Date()).text).toBe('Fotos bleiben intern, bis die Person zugestimmt hat.')
  })
})

describe('consentActions', () => {
  it.each([
    ['missing', null, ['paper', 'request']],
    ['refused', null, ['paper', 'request']],
    ['expiring', stored(), ['paper', 'request', 'revoke']],
    ['allowed', stored(), ['change', 'revoke']],
    // Den Umfang einer digitalen Einwilligung hat die Person gewaehlt: daneben kommt ein Formular, geaendert wird sie nicht.
    ['allowed', stored({ origin: 'digital' }), ['paper', 'revoke']],
    ['limited', stored(), ['change', 'request', 'revoke']],
    ['not_yet_valid', stored(), ['change', 'revoke']],
  ] as const)('offers what fits the state: %s', (state, record, actions) => {
    expect(consentActions(consent({ state, record }), child)).toEqual(actions)
  })

  it('offers nothing without the right', () => {
    expect(consentActions(consent({ canManage: false }), child)).toEqual([])
  })

  it('offers to send an open request again, whatever else applies', () => {
    const openRequest = { id: 'request-1' } as Consent['openRequest']
    expect(consentActions(consent({ state: 'requested', openRequest }), child)).toEqual(['paper', 'resend', 'request'])
    expect(consentActions(consent({ state: 'expiring', record: stored(), openRequest }), child)).toEqual(['paper', 'resend', 'request', 'revoke'])
  })

  // Die Unterschrift der Eltern bleibt, wie sie ist; wer erwachsen ist, unterschreibt ein eigenes Formular.
  it('asks an adult for a new form instead of changing the one of the parents', () => {
    expect(consentActions(consent({ state: 'allowed', record: stored() }), adult)).toEqual(['paper', 'revoke'])
    expect(consentActions(consent({ state: 'allowed', record: stored({ signerRole: 'self' }) }), adult)).toEqual(['change', 'revoke'])
  })

  // Die Anfrage gehoert der Abteilung der Person; ohne sie lehnt die API ab.
  it('does not offer an email without a department', () => {
    expect(consentActions(consent(), { ...child, assignments: [] })).toEqual(['paper'])
  })
})

describe('startValues', () => {
  it('starts a new form with social media and website', () => {
    expect(startValues('paper', consent({ record: stored() }), child)).toMatchObject({ purposes: ['social_media', 'website'], mediaKinds: ['photo'], namingAllowed: false, signedAt: '', guardianConfirmed: false })
  })

  it('starts a change with what is stored', () => {
    expect(startValues('change', consent({ record: stored() }), child)).toMatchObject({ purposes: ['social_media'], mediaKinds: ['photo', 'video'], namingAllowed: true, signedAt: '2026-09-01', guardianConfirmed: true })
  })

  it('asks for social media by email and knows only the address of an adult', () => {
    expect(startValues('request', consent(), adult)).toMatchObject({ purposes: ['social_media'], recipientEmail: 'jo@example.org' })
    expect(startValues('request', consent(), child).recipientEmail).toBe('')
  })

  it('leaves the address empty for a second request', () => {
    expect(startValues('request', consent({ state: 'requested', openRequest: { id: 'request-1' } as Consent['openRequest'] }), adult).recipientEmail).toBe('')
  })

  it('does not ask for less than what already applies', () => {
    expect(startValues('request', consent({ state: 'expiring', record: stored() }), child)).toMatchObject({ purposes: ['social_media'], mediaKinds: ['photo', 'video'], namingAllowed: true })
  })
})

describe('submitProblem', () => {
  it('needs a purpose and a kind of media', () => {
    expect(submitProblem(values({ purposes: [] }))).toBe('Bitte mindestens einen Zweck wählen.')
    expect(submitProblem(values({ mediaKinds: [] }))).toBe('Bitte Fotos, Videos oder beides wählen.')
    expect(submitProblem(values())).toBeNull()
  })
})

describe('paperRequest', () => {
  it('stores a new form with its evidence', () => {
    const file = new File(['x'], 'formular.pdf', { type: 'application/pdf' })
    const { path, body } = paperRequest('paper', values({ file }), child, stored())
    expect(path).toBe('/v1/consents')
    const form = body as FormData
    expect(JSON.parse(String(form.get('scopeStructured')))).toEqual({ purposes: ['website'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null })
    expect(Object.fromEntries(['organizationId', 'directoryPersonId', 'signedAt', 'signerRole', 'guardianConfirmed'].map((name) => [name, form.get(name)])))
      .toEqual({ organizationId: 'org-1', directoryPersonId: 'person-1', signedAt: '2026-11-01', signerRole: 'guardian', guardianConfirmed: 'true' })
    expect(form.get('file')).toBeInstanceOf(File)
  })

  it('lets an adult sign for themselves', () => {
    const form = paperRequest('paper', values(), adult, null).body as FormData
    expect([form.get('signerRole'), form.get('guardianConfirmed'), form.get('file')]).toEqual(['self', 'false', null])
  })

  it('replaces a stored form and keeps what the page does not ask', () => {
    expect(paperRequest('change', values(), child, stored())).toEqual({
      path: '/v1/consents/consent-1/supersede',
      body: {
        scopeStructured: { purposes: ['website'], platforms: ['instagram'], mediaKinds: ['photo'], contexts: ['training'], namingAllowed: false, departmentIds: null },
        signedAt: '2026-11-01', signerName: 'Eva Muster', signerRole: 'guardian', guardianConfirmed: true,
      },
    })
  })
})

describe('nextOpenPerson', () => {
  const item = (personId: string, state: PersonListItem['consent'] = 'missing') => ({ personId, name: personId, consent: state }) as PersonListItem

  it('goes on after the current person and starts over at the end', () => {
    const list = [item('a'), item('b'), item('c')]
    expect(nextOpenPerson(list, 'a')?.personId).toBe('b')
    expect(nextOpenPerson(list, 'c')?.personId).toBe('a')
    expect(nextOpenPerson(list, 'x')?.personId).toBe('a')
  })

  it('knows when the next page of the list is needed', () => {
    expect(hasLaterOpenPerson([item('a'), item('b')], 'a')).toBe(true)
    expect(hasLaterOpenPerson([item('a'), item('b', 'requested')], 'a')).toBe(false)
    expect(hasLaterOpenPerson([item('a')], 'x')).toBe(false)
  })

  it('skips who has already been asked and never returns the current person', () => {
    expect(nextOpenPerson([item('a'), item('b', 'requested'), item('c')], 'a')?.personId).toBe('c')
    expect(nextOpenPerson([item('a'), item('b', 'requested')], 'a')).toBeNull()
  })
})
