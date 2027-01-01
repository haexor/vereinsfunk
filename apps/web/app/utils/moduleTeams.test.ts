import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { WORKSPACE_PERMISSIONS } from '../composables/useScope'
import { moduleTeams } from './moduleTeams'

const scopes = [{
  organizationId: 'org',
  organizationRoles: [] as string[],
  departments: [
    { id: 'football', name: 'Fussball', roles: [] as string[], teams: [{ id: 'u13', name: 'U13', roles: ['team_manager'] }, { id: 'u15', name: 'U15', roles: [] }] },
    { id: 'handball', name: 'Handball', roles: ['department_admin'], teams: [{ id: 'h1', name: 'Herren', roles: [] }] },
  ],
}] as unknown as SessionScope[]

describe('moduleTeams', () => {
  it('lists the teams a person can work in, across the club', () => {
    expect(moduleTeams(scopes, 'org').map((team) => `${team.departmentName}/${team.name}`)).toEqual(['Fussball/U13', 'Handball/Herren'])
  })

  it('knows no teams without a matching club', () => {
    expect(moduleTeams(scopes, null)).toEqual([])
    expect(moduleTeams(scopes, 'anderer')).toEqual([])
  })

  it('bietet Mannschaften, fuer die jemand nur die Karten hat, nicht im PlayerBoard an', () => {
    const department = { id: 'd', name: 'Fussball', roles: [{ role: 'contributor', added: ['card.view'], removed: [] }], teams: [{ id: 'u13', name: 'U13', roles: ['team_manager'] }, { id: 'u15', name: 'U15', roles: [] }] }
    const club = [{ organizationId: 'org', organizationRoles: [], departments: [department] }] as unknown as Parameters<typeof moduleTeams>[0]
    expect(moduleTeams(club, 'org').map((team) => team.id)).toEqual(['u13'])
    // Wer das PlayerBoard einrichtet, waehlt dort auch ohne Blick in die Trainings eine Mannschaft.
    department.roles[0]!.added.push('playerboard.manage')
    expect(moduleTeams(club, 'org').map((team) => team.id)).toEqual(['u13', 'u15'])
    expect(moduleTeams(club, 'org', WORKSPACE_PERMISSIONS).map((team) => team.id)).toEqual(['u13', 'u15'])
  })
})
