import type { Grant } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import { frameworkNavigation, visibleFrameworkNavigation } from './frameworkNavigation'
import { anchorScopes, canUsePermission, canUsePermissionAtScope, type MembershipScopeLike } from './registry'

const ORG = '10000000-1000-4000-8000-000000000001'
const DEPT = '10000000-1100-4000-8000-000000000001'
const TEAM = '10000000-1200-4000-8000-000000000001'

/** Sichtbare Eintraege fuer Rollen auf Verein, Abteilung oder Mannschaft im gewaehlten Arbeitsbereich. */
function labelsFor(roles: { organization?: Grant[]; department?: Grant[]; team?: Grant[] }, options: { inDepartment?: boolean; inTeam?: boolean; socialMedia?: boolean } = {}) {
  const membership: MembershipScopeLike = {
    organizationId: ORG,
    organizationRoles: roles.organization ?? [],
    departments: [{ id: DEPT, roles: roles.department ?? [], teams: [{ id: TEAM, roles: roles.team ?? [] }] }],
  }
  const activeScope = { organizationId: ORG, departmentId: options.inDepartment || options.inTeam ? DEPT : null, teamId: options.inTeam ? TEAM : null }
  const anchors = anchorScopes(membership, activeScope)
  return visibleFrameworkNavigation(frameworkNavigation, {
    inDepartment: activeScope.departmentId !== null,
    inTeam: options.inTeam ?? false,
    canUse: (permission) => canUsePermission(null, anchors, permission),
    canUseAtActiveScope: (permission) => canUsePermissionAtScope(null, anchors, activeScope, permission),
    isModuleVisible: () => options.socialMedia ?? true,
  }).map((item) => item.label)
}

describe('framework navigation', () => {
  it('declares the required permission for every framework navigation link', () => {
    expect(frameworkNavigation.every((item) => item.permissions.length > 0)).toBe(true)
  })

  it('shows a player nothing to manage', () => {
    expect(labelsFor({ team: ['player'] })).toEqual([])
  })

  it('shows a coach the pages of the own team', () => {
    expect(labelsFor({ team: ['team_manager'] })).toEqual(['Mitglieder'])
  })

  it('shows the rights page to a team admin and not to a plain coach', () => {
    expect(labelsFor({ team: [{ role: 'team_manager', added: ['member.invite', 'member.remove'], removed: [] }] })).toContain('Rechte')
    expect(labelsFor({ team: ['team_manager'] })).not.toContain('Rechte')
  })

  it('shows a department admin the pages of the department', () => {
    expect(labelsFor({ department: ['department_admin'] })).toEqual([
      'Abteilungen', 'Mitglieder', 'Rechte', 'Datenquellen', 'Richtlinien',
    ])
  })

  it('shows active-scope pages only when the role has permission at the selected scope', () => {
    expect(labelsFor({ department: ['department_admin'] }, { inDepartment: true })).toContain('Marke')
    expect(labelsFor({ department: ['department_admin'] })).not.toContain('Marke')
  })

  it('shows the owner everything in the organization working area and hides organization-only pages in a department', () => {
    expect(labelsFor({ organization: ['organization_owner'] })).toEqual(frameworkNavigation.map((item) => item.label))
    expect(labelsFor({ organization: ['organization_owner'] }, { inDepartment: true })).not.toContain('Tarif')
  })

  it('shows a coach the brand of the own team', () => {
    expect(labelsFor({ team: ['team_manager'] }, { inTeam: true })).toEqual(['Marke', 'Mitglieder'])
  })

  it('hides the post policies when social media is not visible', () => {
    expect(labelsFor({ organization: ['organization_owner'] }, { socialMedia: false })).not.toContain('Richtlinien')
  })

  it('shows a billing admin only the plan', () => {
    expect(labelsFor({ organization: ['billing_admin'] })).toEqual(['Tarif'])
  })
})
