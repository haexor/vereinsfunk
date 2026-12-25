import { describe, expect, it } from 'vitest'
import { defaultScope, findValidScope, parseActiveScope } from './useScope'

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

  it('accepts a team only with an own role and inside its department', () => {
    const team = { organizationId: 'verein-1', departmentId: 'fussball', teamId: 'u13' }
    expect(findValidScope(SCOPES, team)).toEqual(team)
    expect(findValidScope(SCOPES, { ...team, teamId: 'u15' })).toBeNull()
    expect(findValidScope(SCOPES, { ...team, departmentId: 'handball' })).toBeNull()
    expect(findValidScope(SCOPES, { ...team, departmentId: null })).toBeNull()
  })
})
