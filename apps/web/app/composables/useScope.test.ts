import { ref, type Ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultScope, findValidScope, fromScopeSelection, parseActiveScope, selectableTeams, toScopeSelection, useScope } from './useScope'

const SCOPES = [
  {
    organizationId: 'verein-1',
    organizationRoles: [] as string[],
    departments: [
      { id: 'fussball', roles: [] as string[], teams: [{ id: 'u13', roles: ['team_manager'] }, { id: 'u15', roles: [] }] },
      { id: 'handball', roles: [] as string[], teams: [] },
    ],
  },
]

describe('useScope', () => {
  it('starts people with an organization role at the organization, not implicitly at its first department', () => {
    expect(defaultScope([{ ...SCOPES[0]!, organizationRoles: ['organization_owner'] }])).toEqual({ organizationId: 'verein-1', departmentId: null, teamId: null })
  })

  it('starts everyone else where they have a role, the department before its team', () => {
    expect(defaultScope(SCOPES)).toEqual({ organizationId: 'verein-1', departmentId: 'fussball', teamId: 'u13' })
    const [fussball, handball] = SCOPES[0]!.departments
    expect(defaultScope([{ ...SCOPES[0]!, departments: [fussball!, { ...handball!, roles: ['department_admin'] }] }]))
      .toEqual({ organizationId: 'verein-1', departmentId: 'handball', teamId: null })
  })

  it('falls back to the organization without any role below it', () => {
    expect(defaultScope([{ ...SCOPES[0]!, departments: [] }])).toEqual({ organizationId: 'verein-1', departmentId: null, teamId: null })
    expect(defaultScope([])).toBeNull()
  })

  it('keeps both the organization context and an accessible department context valid', () => {
    expect(findValidScope(SCOPES, { organizationId: 'verein-1', departmentId: null, teamId: null })).toEqual({ organizationId: 'verein-1', departmentId: null, teamId: null })
    expect(findValidScope(SCOPES, { organizationId: 'verein-1', departmentId: 'fussball', teamId: null })).toEqual({ organizationId: 'verein-1', departmentId: 'fussball', teamId: null })
  })

  it('discards malformed client state before checking whether it is an accessible scope', () => {
    expect(parseActiveScope({ organizationId: 'verein-1' })).toBeNull()
    expect(parseActiveScope({ organizationId: 'verein-1', departmentId: null, injected: true })).toBeNull()
    expect(parseActiveScope({ organizationId: 'verein-1', departmentId: 'fussball' })).toEqual({
      organizationId: 'verein-1',
      departmentId: 'fussball',
      teamId: null,
    })
  })

  it('offers a team member only the own team, the leadership every team below it', () => {
    const club = SCOPES[0]!
    const fussball = club.departments[0]!
    expect(selectableTeams(club, fussball).map((team) => team.id)).toEqual(['u13'])
    expect(selectableTeams(club, { ...fussball, roles: ['department_admin'] }).map((team) => team.id)).toEqual(['u13', 'u15'])
    expect(selectableTeams({ organizationRoles: ['organization_owner'] }, fussball).map((team) => team.id)).toEqual(['u13', 'u15'])
  })

  it('does not count a side role such as contributor or social manager as leadership', () => {
    const club = SCOPES[0]!
    const fussball = club.departments[0]!
    expect(selectableTeams(club, { ...fussball, roles: ['contributor'] }).map((team) => team.id)).toEqual(['u13'])
    expect(selectableTeams({ organizationRoles: ['social_manager'] }, fussball).map((team) => team.id)).toEqual(['u13'])
  })

  it('offers every team below to a person who was given the cards or the PlayerBoard there', () => {
    const fussball = SCOPES[0]!.departments[0]!
    for (const permission of ['card.view', 'card.manage', 'training.manage', 'playerboard.manage'] as const) {
      expect(selectableTeams({ organizationRoles: [{ role: 'social_manager', added: [permission], removed: [] }] }, fussball).map((team) => team.id)).toEqual(['u13', 'u15'])
    }
  })

  it('lets the leadership work in a team without an own role in it', () => {
    const team = { organizationId: 'verein-1', departmentId: 'fussball', teamId: 'u15' }
    expect(findValidScope([{ ...SCOPES[0]!, organizationRoles: ['organization_owner'] }], team)).toEqual(team)
  })

  it.each([
    ['organization', { departmentId: null, teamId: null }],
    ['department:handball', { departmentId: 'handball', teamId: null }],
    ['team:u13', { departmentId: 'fussball', teamId: 'u13' }],
  ])('turns the selection %s into its scope and back', (selection, expected) => {
    const scope = fromScopeSelection(SCOPES[0]!, selection)
    expect(scope).toEqual({ organizationId: 'verein-1', ...expected })
    expect(toScopeSelection(scope)).toBe(selection)
  })

  it('ignores a selected team that does not exist in the organization', () => {
    expect(fromScopeSelection(SCOPES[0]!, 'team:unknown')).toBeNull()
  })

  it('accepts a team only with an own role and inside its department', () => {
    const team = { organizationId: 'verein-1', departmentId: 'fussball', teamId: 'u13' }
    expect(findValidScope(SCOPES, team)).toEqual(team)
    expect(findValidScope(SCOPES, { ...team, teamId: 'u15' })).toBeNull()
    expect(findValidScope(SCOPES, { ...team, departmentId: 'handball' })).toBeNull()
    expect(findValidScope(SCOPES, { ...team, departmentId: null })).toBeNull()
  })

  describe('active selection', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    function stubNuxt(remembered: unknown) {
      const states = new Map<string, Ref<unknown>>()
      vi.stubGlobal('useState', (key: string, init: () => unknown) => {
        if (!states.has(key)) states.set(key, ref(init()))
        return states.get(key)
      })
      vi.stubGlobal('useCookie', () => ref(remembered))
      vi.stubGlobal('useSession', async () => ref({ scopes: SCOPES }))
    }

    it.each([
      ['a remembered team', { organizationId: 'verein-1', departmentId: 'fussball', teamId: 'u13' }],
      ['the default group', null],
    ])('keeps the same object for %s when a page asks again', async (_label, remembered) => {
      stubNuxt(remembered)
      const first = (await useScope()).value

      expect((await useScope()).value).toBe(first)
    })
  })
})
