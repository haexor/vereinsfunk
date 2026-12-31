import { RoleSchema, type PersonAccess } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { roleDescriptions, roleLabels } from '../composables/roleLabels'
import type { SessionScope } from '../composables/useSession'
import { accessErrorMessage, accessSummary, expiryText, invitationLine, isExpired, placeLabel, startPlace, trustChanged } from './personAccess'

const club = {
  organizationId: 'verein', organizationName: 'SV Nordstadt', organizationRoles: [],
  departments: [{ id: 'fussball', name: 'Fußball', roles: [], teams: [{ id: 'u13', name: 'U13', roles: [] }] }],
} as unknown as SessionScope
const role: PersonAccess['roles'][number] = { membershipId: 'm', scope: 'team', scopeId: 'u13', role: 'player', expiresAt: null, canChangeRole: true, canRemove: true, canSetExpiry: true, changeableTo: [] }
const access = (over: Partial<PersonAccess> = {}): PersonAccess => ({ hasAccess: false, roles: [], invitations: [], grantable: [], trust: [], ...over })
const invitation = { id: 'i', email: 'sam@example.org', role: 'player', departmentId: 'fussball', teamId: 'u13', organizationId: 'verein', expiresAt: '2027-01-09T12:00:00Z' } as PersonAccess['invitations'][number]

describe('accessSummary', () => {
  it.each([
    ['nobody', access(), false, false, 'Kein Zugang', 'Die Person kann sich nicht anmelden. Für Fotos ist das nicht nötig.'],
    ['an open invitation', access({ invitations: [invitation] }), false, false, 'Eingeladen', 'Der Zugang beginnt, sobald die Person die Einladung annimmt.'],
    ['a role', access({ hasAccess: true, roles: [role] }), true, false, 'Hat Zugang', ''],
    ['a role in a group that is not visible', access({ hasAccess: true }), true, false, 'Hat Zugang', 'Aufgaben gibt es nur in anderen Gruppen.'],
    ['an account without a role', access(), true, false, 'Kein Zugang', 'Das Konto ist verbunden, hat aber keine Aufgabe.'],
    ['an account whose role ended', access({ roles: [{ ...role, expiresAt: '2020-01-01T00:00:00Z' }] }), true, false, 'Kein Zugang', 'Die Frist ist abgelaufen.'],
    ['someone who left and still has a role', access({ hasAccess: true, roles: [role] }), true, true, 'Hat noch Zugang', 'Die Person ist ausgetreten. Entziehe ihr die Aufgaben, wenn sie nicht mehr mitarbeitet.'],
    ['someone who left', access(), false, true, 'Kein Zugang', ''],
    ['someone who left with an open invitation', access({ invitations: [invitation] }), false, true, 'Kein Zugang', 'Die Person ist ausgetreten. Die offene Einladung gilt nicht mehr, du kannst sie zurückziehen.'],
  ])('says in words: %s', (_name, state, hasAccount, hasLeft, title, text) => {
    expect(accessSummary(state, { hasAccount, hasLeft })).toEqual({ title, text })
  })
})

describe('places and dates', () => {
  it('names a group the way the lists do', () => {
    expect([placeLabel(club, 'organization', 'verein'), placeLabel(club, 'department', 'fussball'), placeLabel(club, 'team', 'u13')]).toEqual(['SV Nordstadt', 'Fußball', 'Fußball · U13'])
    expect([placeLabel(club, 'team', 'fremd'), placeLabel(null, 'team', 'u13')]).toEqual(['', ''])
  })

  it('names an end in the time zone of the club', () => {
    // 23:59 Uhr in Berlin.
    expect(expiryText('2099-06-30T21:59:59Z', 'Europe/Berlin')).toBe('bis 30.6.2099')
    expect(expiryText('2020-06-30T21:59:59Z', 'Europe/Berlin')).toBe('abgelaufen am 30.6.2020')
    expect(expiryText(null, 'Europe/Berlin')).toBeNull()
    expect([isExpired(null), isExpired('2020-01-01T00:00:00Z'), isExpired('2099-01-01T00:00:00Z')]).toEqual([false, true, false])
  })

  it('describes an invitation without repeating the address', () => {
    expect(invitationLine(invitation, club, 'Europe/Berlin')).toBe('Spielerin/Spieler · Fußball · U13 · gilt bis 9.1.2027')
  })

  it('starts with the group of the person, otherwise with the first possible one', () => {
    const grantable = [{ scope: 'organization', scopeId: 'verein', roles: ['organization_viewer'] }, { scope: 'team', scopeId: 'u13', roles: ['player'] }] as PersonAccess['grantable']
    expect(startPlace(grantable, 'u13')).toBe('u13')
    expect(startPlace(grantable, 'fussball')).toBe('verein')
    expect(startPlace([], 'u13')).toBe('')
  })
})

describe('trustChanged', () => {
  const values = { submitAllowed: true, reviewRequirement: 'inherit' as const, reason: '', expiry: '' }

  it('writes nothing when nothing was changed', () => {
    expect(trustChanged(null, values, 'Europe/Berlin')).toBe(false)
    expect(trustChanged({ submitAllowed: true, reviewRequirement: 'always', reason: 'neu', expiresAt: '2099-06-30T21:59:59Z' }, { ...values, reviewRequirement: 'always', reason: 'neu', expiry: '2099-06-30' }, 'Europe/Berlin')).toBe(false)
  })

  it('notices every single change', () => {
    for (const change of [{ submitAllowed: false }, { reviewRequirement: 'waived' as const }, { reason: 'neu' }, { expiry: '2099-06-30' }]) {
      expect(trustChanged(null, { ...values, ...change }, 'Europe/Berlin')).toBe(true)
    }
  })
})

describe('words for roles and errors', () => {
  it('has a name and one sentence for every role', () => {
    for (const name of RoleSchema.options) {
      expect(roleLabels[name]).toBeTruthy()
      expect(roleDescriptions[name]).toMatch(/^[A-ZÄÖÜ][^.]*\.$/)
    }
  })

  it('says why the last owner stays, and falls back for anything unknown', () => {
    expect(accessErrorMessage('cannot_remove_last_owner', 'x')).toBe('Der Verein braucht mindestens eine Person, die ihn führt.')
    expect(accessErrorMessage('something_else', 'Ging nicht.')).toBe('Ging nicht.')
    expect(accessErrorMessage(undefined, 'Ging nicht.')).toBe('Ging nicht.')
  })
})

describe('access errors', () => {
  it('names a person who left', () => {
    expect(accessErrorMessage('person_left', 'x')).toBe('Diese Person ist ausgetreten.')
  })
})
