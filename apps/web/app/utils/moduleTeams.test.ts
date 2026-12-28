import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { playerboardTeams } from './playerboardTeams'

const scopes = [{
  organizationId: 'org',
  organizationRoles: [] as string[],
  departments: [
    { id: 'football', name: 'Fussball', roles: [] as string[], teams: [{ id: 'u13', name: 'U13', roles: ['team_manager'] }, { id: 'u15', name: 'U15', roles: [] }] },
    { id: 'handball', name: 'Handball', roles: ['department_admin'], teams: [{ id: 'h1', name: 'Herren', roles: [] }] },
  ],
}] as unknown as SessionScope[]

describe('playerboardTeams', () => {
  it('lists the teams a person can work in, across the club', () => {
    expect(playerboardTeams(scopes, 'org').map((team) => `${team.departmentName}/${team.name}`)).toEqual(['Fussball/U13', 'Handball/Herren'])
  })

  it('knows no teams without a matching club', () => {
    expect(playerboardTeams(scopes, null)).toEqual([])
    expect(playerboardTeams(scopes, 'anderer')).toEqual([])
  })
})
