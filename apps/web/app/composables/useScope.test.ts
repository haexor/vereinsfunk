import { describe, expect, it } from 'vitest'
import { defaultScope, findValidScope, fromScopeSelection, parseActiveScope, selectableTeams, toScopeSelection } from './useScope'

const SCOPES = [
  {
    organizationId: 'verein-1',
    departments: [
      { id: 'fussball', teams: [{ id: 'u13', roles: ['team_manager'] }, { id: 'u15', roles: [] }] },
      { id: 'handball', teams: [] },
    ],
  },
]

describe('useScope', () => {
  it('starts at the organization, not implicitly at its first department', () => {
    expect(defaultScope(SCOPES)).toEqual({ organizationId: 'verein-1', departmentId: null, teamId: null })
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

  it('offers only teams with an own role in the sidebar', () => {
    expect(selectableTeams(SCOPES[0]!.departments[0]!).map((team) => team.id)).toEqual(['u13'])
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
})
