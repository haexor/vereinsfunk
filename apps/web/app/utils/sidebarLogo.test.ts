import { describe, expect, it } from 'vitest'
import { resolveSidebarLogoAsset, type SidebarLogoAsset } from './sidebarLogo'

const organizationLogo: SidebarLogoAsset = {
  id: 'organization-logo', departmentId: null, teamId: null, kind: 'logo_primary',
  objectPath: 'organizations/1/brand/organization.png', status: 'ready',
}
const departmentLogo: SidebarLogoAsset = {
  id: 'department-logo', departmentId: 'department-1', teamId: null, kind: 'logo_primary',
  objectPath: 'organizations/1/departments/1/brand/department.png', status: 'ready',
}
const teamLogo: SidebarLogoAsset = {
  id: 'team-logo', departmentId: 'department-1', teamId: 'team-1', kind: 'logo_primary',
  objectPath: 'organizations/1/brand/team.png', status: 'ready',
}

describe('resolveSidebarLogoAsset', () => {
  it('prefers the explicitly selected logo', () => {
    expect(resolveSidebarLogoAsset([organizationLogo, departmentLogo], { departmentId: 'department-1', teamId: null }, 'organization-logo'))
      .toBe(organizationLogo)
  })

  it('uses an uploaded department logo before the club logo when nothing is selected', () => {
    expect(resolveSidebarLogoAsset([organizationLogo, departmentLogo], { departmentId: 'department-1', teamId: null }, null))
      .toBe(departmentLogo)
  })

  it('falls back to the club logo and never shows processing files', () => {
    expect(resolveSidebarLogoAsset([
      { ...departmentLogo, status: 'processing' },
      organizationLogo,
    ], { departmentId: 'department-1', teamId: null }, null)).toBe(organizationLogo)
  })

  it('uses the logo of the active team and never the one of another team', () => {
    const assets = [teamLogo, departmentLogo, organizationLogo]

    expect(resolveSidebarLogoAsset(assets, { departmentId: 'department-1', teamId: 'team-1' }, null)).toBe(teamLogo)
    expect(resolveSidebarLogoAsset(assets, { departmentId: 'department-1', teamId: 'team-2' }, null)).toBe(departmentLogo)
  })
})
