import { rolePermissions, type Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import { areaDefinitions, menuForPath, visibleAreas } from './areas'
import { frameworkNavigation, visibleFrameworkNavigation } from './frameworkNavigation'
import { anchorScopes, appModuleOrder, appModuleRegistry, canUsePermission, canUsePermissionAtScope, type MembershipScopeLike } from './registry'

const ORG = 'verein'
const DEPT = 'fussball'
const TEAM = 'u13'
const core = ['/', '/kalender']
const modulePages = appModuleOrder.flatMap((module) => [
  ...appModuleRegistry[module].navigation,
  ...appModuleRegistry[module].managementNavigation,
])
const allPages = [...core.map((to) => ({ label: to, to })), ...frameworkNavigation, ...modulePages]

/** Bereiche, Menuepunkte und Unterseiten einer Rolle im Arbeitsbereich Verein oder Mannschaft. */
function areasFor(roles: { organization?: Role[]; team?: Role[] }, inTeam = false) {
  const membership: MembershipScopeLike = {
    organizationId: ORG,
    organizationRoles: roles.organization ?? [],
    departments: [{ id: DEPT, roles: [], teams: [{ id: TEAM, roles: roles.team ?? [] }] }],
  }
  const active = { organizationId: ORG, departmentId: inTeam ? DEPT : null, teamId: inTeam ? TEAM : null }
  const anchors = anchorScopes(membership, active)
  const context = {
    inDepartment: inTeam,
    inTeam,
    canUse: (permission: Parameters<typeof canUsePermission>[2]) => canUsePermission(null, anchors, permission),
    canUseAtActiveScope: (permission: Parameters<typeof canUsePermission>[2]) => canUsePermissionAtScope(null, anchors, active, permission),
    isModuleVisible: () => true,
  }
  const pages = [
    ...allPages.filter((page) => core.includes(page.to)),
    ...visibleFrameworkNavigation([...frameworkNavigation, ...modulePages], context),
  ]
  return Object.fromEntries(visibleAreas(pages).map((area) => [area.label, area.menu.map((item) => item.label)]))
}

describe('areas', () => {
  it('places every navigation page in exactly one menu entry', () => {
    const placed = areaDefinitions.flatMap((area) => area.menu.flatMap((item) => item.pages))
    expect([...placed].sort()).toEqual(allPages.map((page) => page.to).sort())
  })

  it('keeps every area menu at six entries or fewer', () => {
    for (const area of areaDefinitions) expect(area.menu.length, area.label).toBeLessThanOrEqual(6)
  })

  it.each([
    ['/', 'start', 'Start'],
    ['/einstellungen', 'social_media', 'Einstellungen'],
    ['/einstellungen/tarif', 'verein', 'Einstellungen'],
    ['/erstellen', 'social_media', 'Beiträge'],
    ['/personen/42', 'verein', 'Mitglieder'],
    ['/mitglieder/neu', 'verein', 'Mitglieder'],
    ['/playerboard', 'playerboard', 'Rangliste'],
    ['/playerboard/trainings/neu', 'playerboard', 'Trainings'],
    ['/playerboard/spiele/42', 'playerboard', 'Spiele'],
    ['/matchspace/spiele/g1', 'matchspace', 'Spiele'],
    ['/card-creator/p1', 'card_creator', 'Karten'],
  ])('finds the most specific entry for %s', (path, area, item) => {
    expect(menuForPath(path)).toEqual({ area, item })
  })

  it.each(['/profil', '/modul-inaktiv', '/beitraege-archiv'])('leaves %s outside every area', (path) => {
    expect(menuForPath(path)).toBeNull()
  })

  it('leads a menu entry and its area to the first allowed page', () => {
    const [verein] = visibleAreas(allPages.filter((page) => ['/mitglieder', '/struktur'].includes(page.to)))
    expect(verein).toMatchObject({ label: 'Verein', to: '/mitglieder' })
    expect(verein?.menu).toEqual([
      { label: 'Mitglieder', to: '/mitglieder', pages: [{ label: 'Mitglieder', to: '/mitglieder' }] },
      { label: 'Abteilungen', to: '/struktur', pages: [{ label: 'Abteilungen', to: '/struktur' }] },
    ])
  })

  it('shows the owner every area and menu entry', () => {
    expect(areasFor({ organization: ['organization_owner'] })).toEqual({
      Start: ['Start'],
      Verein: ['Kalender', 'Mitglieder', 'Abteilungen', 'Marke', 'Einstellungen'],
      'Social Media': ['Beiträge', 'Assistent', 'Auswertung', 'Einstellungen'],
      PlayerBoard: ['Rangliste', 'Trainings', 'Spiele', 'Kader', 'Einstellungen'],
      Matchspace: ['Spiele'],
      'Card Creator': ['Karten'],
    })
  })

  it('shows a player the calendar, the PlayerBoard, Matchspace and cards', () => {
    expect(areasFor({ team: ['player'] }, true)).toEqual({
      Start: ['Start'],
      Verein: ['Kalender'],
      PlayerBoard: ['Rangliste', 'Trainings', 'Spiele', 'Kader'],
      Matchspace: ['Spiele'],
      'Card Creator': ['Karten'],
    })
  })

  it('leads a coach to the list of members', () => {
    const pages = visibleFrameworkNavigation(frameworkNavigation, {
      inDepartment: true, inTeam: true, canUse: (permission) => rolePermissions.team_manager.has(permission), canUseAtActiveScope: () => false, isModuleVisible: () => true,
    }).map((page) => page.to)
    expect(pages).toContain('/mitglieder')
  })

  it('shows a coach no club settings', () => {
    const areas = areasFor({ team: ['team_manager'] }, true)
    expect(areas.Verein).toEqual(['Kalender', 'Mitglieder', 'Marke'])
    expect(areas['Social Media']).toContain('Beiträge')
  })
})
