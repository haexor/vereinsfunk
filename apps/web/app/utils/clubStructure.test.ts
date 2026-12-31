import type { PolicySetting } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { ApiRequestError } from './apiClient'
import { buildClubGroups, groupErrorMessage, groupLine, groupSections, hasModule, lockedBy, moduleErrorMessage, moduleRows, peopleCount, peopleLink } from './clubStructure'

const free = { effective: true, ownValue: null, lockedByAncestor: false, canEdit: true }
const setting = (scope: PolicySetting['scope'], scopeId: string, over: Partial<PolicySetting> = {}): PolicySetting => ({ scope, scopeId, name: scopeId, inviteAllowed: free, postsVisibleOrgWide: free, ...over })
const build = (over: Partial<Parameters<typeof buildClubGroups>[0]> = {}) => buildClubGroups({
  organization: { organizationId: 'club', organizationName: 'SV Nordstadt' },
  departments: [{ id: 'football', name: 'Fußball', archived_at: null }, { id: 'chess', name: 'Schach', archived_at: '2026-01-01' }],
  teams: [
    { id: 'u13', name: 'U13', department_id: 'football', archived_at: null },
    { id: 'old', name: 'Alte Herren', department_id: 'football', archived_at: '2026-01-01' },
    { id: 'chess1', name: 'Schach 1', department_id: 'chess', archived_at: null },
  ],
  settings: [setting('organization', 'club')],
  sizes: [{ scope: 'organization', scopeId: 'club', people: 9 }, { scope: 'department', scopeId: 'football', people: 1 }],
  ...over,
})

describe('club structure', () => {
  it('lists the club, its departments and their teams with the number of people', () => {
    expect(build().map(({ id, scope, people }) => [id, scope, people])).toEqual([
      ['club', 'organization', 9], ['football', 'department', 1], ['u13', 'team', null], ['old', 'team', null], ['chess', 'department', null], ['chess1', 'team', null],
    ])
  })

  it('keeps archived groups findable in a section of their own', () => {
    const { active, archived } = groupSections(build())
    expect(active.map(({ department, teams }) => [department.id, teams.map((team) => team.id)])).toEqual([['football', ['u13']]])
    // Die Mannschaft einer archivierten Abteilung steht bei ihr, auch wenn sie selbst nicht archiviert ist.
    expect(archived.map((group) => group.id)).toEqual(['old', 'chess', 'chess1'])
  })

  // Eine Mannschaftsrolle zeigt ueber RLS die Mannschaft, aber nicht deren Abteilung.
  it('does not drop a team whose department is hidden', () => {
    const groups = build({ departments: [], teams: [{ id: 'u13', name: 'U13', department_id: 'football', archived_at: null }] })
    expect(groupSections(groups).active.map(({ department, teams }) => [department.id, teams.length])).toEqual([['u13', 0]])
  })

  it('counts in words', () => {
    expect([peopleCount(1), peopleCount(0), peopleCount(12), peopleCount(null)]).toEqual(['1 Person', '0 Personen', '12 Personen', ''])
  })

  it('describes a group in one line', () => {
    const [club, football, u13, old] = build()
    expect([club, football, u13, old].map((group) => groupLine(group!, build()))).toEqual([
      'Verein, 9 Personen', 'Abteilung, 1 Person', 'Mannschaft in Fußball', 'Mannschaft in Fußball, archiviert',
    ])
  })

  it('names the level that has switched a rule off', () => {
    const off = { effective: false, ownValue: false, lockedByAncestor: false, canEdit: true }
    const locked = { effective: false, ownValue: null, lockedByAncestor: true, canEdit: true }
    const byDepartment = build({ settings: [setting('organization', 'club'), setting('department', 'football', { inviteAllowed: off }), setting('team', 'u13', { inviteAllowed: locked })] })
    const team = byDepartment.find((group) => group.id === 'u13')!
    expect([lockedBy(team, byDepartment, 'inviteAllowed'), lockedBy(team, byDepartment, 'postsVisibleOrgWide')]).toEqual(['Fußball', null])

    // Sind beide aus, entscheidet der Verein: Ihn muss man zuerst fragen.
    const byClub = build({ settings: [setting('organization', 'club', { inviteAllowed: off }), setting('department', 'football', { inviteAllowed: { ...off, lockedByAncestor: true } }), setting('team', 'u13', { inviteAllowed: locked })] })
    expect(lockedBy(byClub.find((group) => group.id === 'u13')!, byClub, 'inviteAllowed')).toBe('SV Nordstadt')
  })

  it('opens the people of a group, for a team without an own role those of its department', () => {
    const [club, football, u13] = build()
    const session = { organizationRoles: [] as string[], departments: [{ id: 'football', roles: [] as string[], teams: [{ id: 'u13', roles: [] as string[] }] }] }
    expect(peopleLink(club!, session)).toEqual({ to: '/mitglieder?verein=club&bereich=organization', label: 'Mitglieder ansehen' })
    expect(peopleLink(football!, session).to).toContain('bereich=department%3Afootball')
    expect(peopleLink(u13!, session)).toEqual({ to: '/mitglieder?verein=club&bereich=department%3Afootball', label: 'Mitglieder der Abteilung ansehen' })
    expect(peopleLink(u13!, { ...session, departments: [{ id: 'football', roles: [], teams: [{ id: 'u13', roles: ['team_manager'] }] }] })).toEqual({ to: '/mitglieder?verein=club&bereich=team%3Au13', label: 'Mitglieder ansehen' })
  })

  it('knows whether a module is active in this group', () => {
    const entry = (scope: 'department' | 'team', scopeId: string, enabled: boolean) => ({ scope, scopeId, name: scopeId, departmentId: 'football', own: null, canEdit: true, modules: [{ module: 'social_media' as const, enabled, blockedBy: null }] })
    const entries = [entry('department', 'football', true), entry('team', 'u13', false)]
    const [club, football, u13] = build()
    expect([hasModule(entries, football!, 'social_media'), hasModule(entries, u13!, 'social_media')]).toEqual([true, false])
    // Unbekannt, etwa nach einem Ladefehler: nichts verstecken (wie useScopeModules).
    expect([hasModule(null, football!, 'social_media'), hasModule(entries, club!, 'social_media')]).toEqual([true, true])
  })

  it('explains why a step did not work', () => {
    const failed = (code: string) => groupErrorMessage(new ApiRequestError(code, 409), 'Hat nicht geklappt.')
    expect(failed('team_name_taken')).toContain('schon eine Mannschaft mit diesem Namen')
    expect(failed('structure_limit_reached')).toContain('Tarif')
    expect(failed('last_department_cannot_be_deleted')).toContain('letzte Abteilung')
    for (const code of ['department_delete_blocked', 'team_delete_blocked']) expect(failed(code)).toContain('archivieren')
    expect(failed('unknown')).toBe('Hat nicht geklappt.')
    expect(groupErrorMessage(new Error('offline'), 'Hat nicht geklappt.')).toBe('Hat nicht geklappt.')
  })
})

describe('module switches of a group', () => {
  const entry = (over: object = {}) => ({
    scope: 'department' as const, scopeId: 'football', name: 'Fußball', departmentId: 'football', own: ['social_media' as const], canEdit: true,
    modules: [
      { module: 'social_media' as const, enabled: true, blockedBy: null },
      { module: 'playerboard' as const, enabled: false, blockedBy: 'department' as const },
      { module: 'matchspace' as const, enabled: true, blockedBy: null },
      { module: 'card_creator' as const, enabled: true, blockedBy: null },
    ],
    ...over,
  })

  it('lets the group switch a module it has on or has switched off itself', () => {
    expect(moduleRows(entry()).map(({ module, isOn, canSwitch, reason }) => [module, isOn, canSwitch, reason])).toEqual([
      ['social_media', true, true, ''],
      ['playerboard', false, true, ''],
      ['matchspace', true, true, ''],
      ['card_creator', true, true, ''],
    ])
  })

  it('says why a module cannot be switched on here', () => {
    const rows = moduleRows(entry({ modules: [{ module: 'playerboard', enabled: false, blockedBy: 'organization' }] }))
    expect(rows.find((row) => row.module === 'playerboard')).toMatchObject({ isOn: false, canSwitch: false, reason: 'vom Verein abgeschaltet' })
  })

  it('offers no switch to someone who may not manage the group', () => {
    expect(moduleRows(entry({ canEdit: false })).map((row) => row.canSwitch)).toEqual([false, false, false, false])
  })

  it('counts the planned posts that keep a module from being switched off', () => {
    const error = new ApiRequestError('module_has_active_publications', 409, { error: 'x', ...{ publications: [{}, {}] } })
    expect(moduleErrorMessage(error)).toContain('2 Veröffentlichungen sind eingeplant')
    expect(moduleErrorMessage(new ApiRequestError('module_not_available', 409))).toContain('im Tarif')
    expect(moduleErrorMessage(new Error('x'))).toBe('Die Modulauswahl konnte nicht gespeichert werden.')
  })
})
