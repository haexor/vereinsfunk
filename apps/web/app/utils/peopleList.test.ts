import type { PersonListItem } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { filterFromQuery, filterToQuery, groupsForNewPerson, personLine } from './peopleList'

const club = {
  organizationId: 'verein', organizationName: 'SV Nordstadt', organizationRoles: [],
  departments: [
    { id: 'fussball', name: 'Fußball', roles: [], teams: [{ id: 'u13', name: 'U13', roles: [] }, { id: 'u15', name: 'U15', roles: [] }] },
    { id: 'handball', name: 'Handball', roles: [], teams: [] },
  ],
} as unknown as SessionScope
const chosen = (departmentId: string | null = null, teamId: string | null = null) => ({ organizationId: 'verein', departmentId, teamId })
const person = (over: Partial<PersonListItem> = {}): PersonListItem => ({ personId: 'p', accountId: null, name: 'Sam', groups: [{ departmentId: 'fussball', teamId: 'u13' }], hasAccess: false, hasLeft: false, invited: false, accessExpired: false, roles: [], consent: null, ...over })

describe('personLine', () => {
  it('names the group of a person', () => {
    expect(personLine(person(), club, chosen())).toBe('U13')
    expect(personLine(person({ groups: [{ departmentId: 'fussball', teamId: null }] }), club, chosen())).toBe('Fußball')
    expect(personLine(person({ groups: [] }), club, chosen())).toBe('')
  })

  it('does not repeat the chosen group', () => {
    expect(personLine(person(), club, chosen('fussball', 'u13'))).toBe('')
    expect(personLine(person(), club, chosen('fussball'))).toBe('U13')
  })

  it('names roles, and their group only where it differs', () => {
    const roles: PersonListItem['roles'] = [{ scope: 'team', scopeId: 'u13', role: 'team_manager' }, { scope: 'department', scopeId: 'fussball', role: 'approver' }, { scope: 'organization', scopeId: 'verein', role: 'organization_admin' }]

    expect(personLine(person({ roles }), club, chosen())).toBe('U13 · Trainer, Prüferin (Fußball), Vereinsadmin')
    expect(personLine(person({ personId: null, groups: [], roles }), club, chosen('fussball', 'u13'))).toBe('Trainer, Prüferin (Fußball), Vereinsadmin')
  })

  it('says when someone left', () => {
    expect(personLine(person({ hasLeft: true }), club, chosen())).toBe('Ausgetreten · U13')
  })

  it('says when someone is invited', () => {
    expect(personLine(person({ invited: true }), club, chosen())).toBe('Eingeladen · U13')
    expect(personLine(person({ accessExpired: true }), club, chosen())).toBe('Zugang abgelaufen · U13')
  })
})

describe('groupsForNewPerson', () => {
  const labels = (allowed: (scope: { departmentId?: string; teamId?: string }) => boolean) => groupsForNewPerson(club, allowed).map((group) => [group.value, group.label])

  it('offers the club, its departments and all teams to the club management', () => {
    expect(labels(() => true)).toEqual([
      ['organization', 'SV Nordstadt'], ['department:fussball', 'Fußball'], ['team:u13', 'Fußball · U13'], ['team:u15', 'Fußball · U15'], ['department:handball', 'Handball'],
    ])
  })

  it('offers a coach the own team only', () => {
    expect(labels((scope) => scope.teamId === 'u13')).toEqual([['team:u13', 'Fußball · U13']])
  })
})

describe('filter in the address', () => {
  it('reads and writes the word from the address', () => {
    expect(filterFromQuery('einwilligung')).toBe('consent_open')
    expect(filterFromQuery('zugang')).toBe('with_access')
    expect([filterFromQuery(undefined), filterFromQuery('anderes'), filterFromQuery(['zugang'])]).toEqual(['all', 'all', 'all'])
    expect([filterToQuery('consent_open'), filterToQuery('with_access'), filterToQuery('all')]).toEqual(['einwilligung', 'zugang', undefined])
  })
})
