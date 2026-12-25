import { describe, expect, it } from 'vitest'
import { parseGroupBrands, resolveGroupBrand, type GroupBrandRows } from './groupBrands'

const ORGANIZATION_ID = '10000000-0000-4000-8000-000000000001'
const DEPARTMENT_ID = '10000000-0000-4000-8000-000000000002'
const TEAM_ID = '10000000-0000-4000-8000-000000000003'
const CLUB_LOGO_ID = '10000000-0000-4000-8000-000000000004'
const OTHER_ORGANIZATION_ID = '20000000-0000-4000-8000-000000000001'

const club = { organizationId: ORGANIZATION_ID, departmentId: null, teamId: null }
const department = { ...club, departmentId: DEPARTMENT_ID }
const team = { ...department, teamId: TEAM_ID }

const organizationRow = {
  organization_id: ORGANIZATION_ID, primary_color: '#102030', accent_color: '#a0b0c0',
  logo_asset_id: CLUB_LOGO_ID, allow_department_overrides: true, locked_fields: [] as string[],
}
const departmentRow = {
  department_id: DEPARTMENT_ID, primary_color: '#304050', accent_color: null,
  logo_asset_id: null, allow_team_overrides: true, locked_fields: [] as string[],
}
const teamRow = { team_id: TEAM_ID, primary_color: null, accent_color: '#ffcc00', logo_asset_id: null }
const logoRow = {
  id: CLUB_LOGO_ID, organization_id: ORGANIZATION_ID, department_id: null, team_id: null,
  kind: 'logo_primary', object_path: 'logos/club.png', status: 'ready',
}

function brands(rows: Partial<Record<keyof GroupBrandRows, unknown[]>> = {}) {
  return parseGroupBrands([ORGANIZATION_ID], {
    organizations: [organizationRow], departments: [departmentRow], teams: [teamRow], logos: [logoRow], ...rows,
  })
}

describe('resolveGroupBrand', () => {
  it('uses the own colours of each level and inherits the rest', () => {
    expect(resolveGroupBrand(brands(), club)).toEqual({ primaryColor: '#102030', accentColor: '#a0b0c0', logoPath: 'logos/club.png' })
    expect(resolveGroupBrand(brands(), department)).toMatchObject({ primaryColor: '#304050', accentColor: '#a0b0c0' })
    expect(resolveGroupBrand(brands(), team)).toMatchObject({ primaryColor: '#304050', accentColor: '#ffcc00' })
  })

  it('respects fields locked by the club', () => {
    const locked = brands({ organizations: [{ ...organizationRow, locked_fields: ['primaryColor'] }] })

    expect(resolveGroupBrand(locked, department)).toMatchObject({ primaryColor: '#102030' })
  })

  it('ignores departments and teams when the club does not allow own brands', () => {
    const closed = brands({ organizations: [{ ...organizationRow, allow_department_overrides: false }] })

    expect(resolveGroupBrand(closed, team)).toMatchObject({ primaryColor: '#102030', accentColor: '#a0b0c0' })
  })

  it('lets a team differ when its department has no brand profile yet', () => {
    expect(resolveGroupBrand(brands({ departments: [] }), team)).toMatchObject({ primaryColor: '#102030', accentColor: '#ffcc00' })
  })

  it('lets a department differ when its club has no brand profile yet', () => {
    expect(resolveGroupBrand(brands({ organizations: [] }), department)).toMatchObject({ primaryColor: '#304050' })
  })

  it('skips a row that fails validation instead of all brands', () => {
    const broken = brands({ departments: [{ ...departmentRow, primary_color: 'red' }] })

    expect(resolveGroupBrand(broken, department)).toMatchObject({ primaryColor: '#102030' })
  })

  it('falls back to the product brand for a club without a brand profile', () => {
    expect(resolveGroupBrand(brands({ organizations: [], logos: [] }), club))
      .toEqual({ primaryColor: '#163a2c', accentColor: '#caff4a', logoPath: null })
  })

  it('never shows the logo of another club', () => {
    const foreign = brands({
      organizations: [{ ...organizationRow, logo_asset_id: null }],
      logos: [{ ...logoRow, organization_id: OTHER_ORGANIZATION_ID }],
    })

    expect(resolveGroupBrand(foreign, club)).toMatchObject({ logoPath: null })
  })

  describe('uploaded but not selected logos', () => {
    const departmentLogo = { ...logoRow, id: TEAM_ID, department_id: DEPARTMENT_ID, object_path: 'logos/department.png' }
    const teamLogo = { ...departmentLogo, id: DEPARTMENT_ID, team_id: TEAM_ID, object_path: 'logos/team.png' }
    const unselected = { ...organizationRow, logo_asset_id: null }
    const logos = [teamLogo, departmentLogo, logoRow]

    it.each([
      ['the club locks the logo', { ...unselected, locked_fields: ['logoAssetId'] }],
      ['the club forbids own brands', { ...unselected, allow_department_overrides: false }],
    ])('shows the club logo when %s', (_label, organization) => {
      const locked = brands({ organizations: [organization], logos })

      expect(resolveGroupBrand(locked, department)?.logoPath).toBe('logos/club.png')
      expect(resolveGroupBrand(locked, team)?.logoPath).toBe('logos/club.png')
    })

    it.each([
      ['locks the logo', { ...departmentRow, locked_fields: ['logoAssetId'] }],
      ['forbids own brands', { ...departmentRow, allow_team_overrides: false }],
    ])('shows the department logo to a team when the department %s', (_label, row) => {
      expect(resolveGroupBrand(brands({ organizations: [unselected], departments: [row], logos }), team)?.logoPath)
        .toBe('logos/department.png')
    })

    it('shows the own logo when nothing is locked', () => {
      expect(resolveGroupBrand(brands({ organizations: [unselected], logos }), team)?.logoPath).toBe('logos/team.png')
    })
  })

  it('does not know the brand of a club that was not loaded', () => {
    expect(resolveGroupBrand(brands(), { ...club, organizationId: OTHER_ORGANIZATION_ID })).toBeNull()
    expect(resolveGroupBrand(null, club)).toBeNull()
  })
})
