import type { AssignedApprovalStage } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { approvalTask, fixtureScore, matchAnalysisPath, nearestGroup, setupTasks, sortTasks, taskDetail, upcomingDates } from './startPage'

const CLUB: SessionScope = {
  organizationId: 'verein',
  organizationName: 'SV Nordstadt',
  organizationTimezone: 'Europe/Berlin',
  organizationRoles: [],
  departments: [
    { id: 'fussball', name: 'Fußball', roles: [], teams: [{ id: 'u13', name: 'U13', roles: ['team_manager'] }, { id: 'u15', name: 'U15', roles: [] }] },
  ],
}
const stage = (post: AssignedApprovalStage['post'], isOverdue = false) => ({ id: 'stufe', isOverdue, post }) as AssignedApprovalStage

describe('nearestGroup', () => {
  it.each([
    ['the own team', { departmentId: 'fussball', teamId: 'u13' }, 'U13', { departmentId: 'fussball', teamId: 'u13' }],
    // Als Bereich nicht waehlbar: die Abteilung darueber.
    ['a team without an own role', { departmentId: 'fussball', teamId: 'u15' }, 'Fußball', { departmentId: 'fussball', teamId: null }],
    ['a department', { departmentId: 'fussball', teamId: null }, 'Fußball', { departmentId: 'fussball', teamId: null }],
    ['an unknown department', { departmentId: 'handball', teamId: null }, 'SV Nordstadt', { departmentId: null, teamId: null }],
    ['the club', { departmentId: null, teamId: null }, 'SV Nordstadt', { departmentId: null, teamId: null }],
  ])('finds the selectable group for %s', (_label, target, name, scope) => {
    expect(nearestGroup(CLUB, target)).toEqual({ name, scope: { organizationId: 'verein', ...scope } })
  })
})

describe('approvalTask', () => {
  it('names the post and opens it in its group', () => {
    expect(approvalTask(CLUB, stage({ id: 'p', title: 'Heimsieg', departmentId: 'fussball', teamId: 'u13' }))).toMatchObject({
      title: 'Beitrag freigeben: Heimsieg',
      groupName: 'U13',
      area: 'Social Media',
      to: '/beitraege/p',
      scope: { organizationId: 'verein', departmentId: 'fussball', teamId: 'u13' },
    })
  })

  it('works without a title and without a post', () => {
    expect(approvalTask(CLUB, stage({ id: 'p', title: '', departmentId: null, teamId: null })).title).toBe('Beitrag freigeben')
    expect(approvalTask(CLUB, stage(null))).toMatchObject({ groupName: 'SV Nordstadt', to: '/beitraege' })
  })
})

describe('taskDetail', () => {
  it('names the club only for people in several clubs, and never twice', () => {
    const team = approvalTask(CLUB, stage({ id: 'p', title: '', departmentId: 'fussball', teamId: 'u13' }))
    expect(taskDetail(team, false)).toBe('U13, Social Media')
    expect(taskDetail(team, true)).toBe('U13, SV Nordstadt, Social Media')
    expect(taskDetail(approvalTask(CLUB, stage(null)), true)).toBe('SV Nordstadt, Social Media')
  })
})

describe('setupTasks', () => {
  const open = { hasLogo: false, hasResponsiblePerson: false, completedSteps: [] }

  it('lists only what is still missing, at club level', () => {
    expect(setupTasks(CLUB, open).map((task) => task.to)).toEqual(['/marke', '/einstellungen/impressum'])
    expect(setupTasks(CLUB, { ...open, hasLogo: true }).map((task) => task.to)).toEqual(['/einstellungen/impressum'])
    expect(setupTasks(CLUB, { ...open, completedSteps: ['branding', 'responsible_person'] })).toEqual([])
    expect(setupTasks(CLUB, open)[0]!.scope).toEqual({ organizationId: 'verein', departmentId: null, teamId: null })
  })
})

it('puts overdue tasks first and keeps the order otherwise', () => {
  const tasks = [approvalTask(CLUB, { ...stage(null), id: 'a' }), approvalTask(CLUB, { ...stage(null, true), id: 'b' }), approvalTask(CLUB, { ...stage(null), id: 'c' })]
  expect(sortTasks(tasks).map((task) => task.key)).toEqual(['approval:b', 'approval:a', 'approval:c'])
})

describe('matchAnalysisPath', () => {
  it('leads to the match only for teams the person can open in PlayerBoard', () => {
    expect(matchAnalysisPath({ id: 'spiel', team_id: 'u13' }, [{ id: 'u13' }])).toBe('/playerboard/spiele/spiel?team=u13')
    expect(matchAnalysisPath({ id: 'spiel', team_id: 'u15' }, [{ id: 'u13' }])).toBeNull()
    expect(matchAnalysisPath({ id: 'spiel', team_id: null }, [{ id: 'u13' }])).toBeNull()
  })
})

describe('fixtureScore', () => {
  it('puts the own team first at home and away', () => {
    expect(fixtureScore({ is_home: true, home_score: 3, away_score: 1 })).toBe('3:1')
    expect(fixtureScore({ is_home: false, home_score: 3, away_score: 1 })).toBe('1:3')
  })
})

describe('upcomingDates', () => {
  const fixture = { id: 'f', department_id: null, team_id: null, opponent_name: 'TuS', own_team_label: null, kickoff_at: '2026-03-14T14:00:00Z', kickoff_time_confirmed: true, venue_name: null, is_home: false }
  const event = { id: 'e', department_id: null, team_id: null, title: 'Sommerfest', starts_at: '2026-03-13T23:30:00Z', all_day: false, location_name: 'Vereinsheim' }

  it('merges matches and events by date in the time zone of the club', () => {
    const dates = upcomingDates({ fixtures: [fixture], events: [event] }, 'Europe/Berlin')
    expect(dates.map((date) => [date.title, date.day, date.detail])).toEqual([
      ['Sommerfest', 'Sa., 14. März', '00:30, Vereinsheim'],
      ['Spiel gegen TuS', 'Sa., 14. März', '15:00, auswärts'],
    ])
  })

  it('leaves out an unconfirmed kickoff time and shows at most three dates', () => {
    const open = { ...fixture, kickoff_time_confirmed: false }
    const dates = upcomingDates({ fixtures: [open, { ...open, id: 'f2' }, { ...open, id: 'f3' }, { ...open, id: 'f4' }], events: [] }, 'Europe/Berlin')
    expect(dates).toHaveLength(3)
    expect(dates[0]!.detail).toBe('Uhrzeit offen, auswärts')
  })
})
