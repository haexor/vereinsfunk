import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { occasionLink, postOccasions } from './postOccasions'
import { upcomingDates } from './startPage'

const ID = '10000000-1000-4000-8000-000000000001'
const played = { id: ID, department_id: 'fussball', team_id: 'u13', opponent_name: 'TuS', own_team_label: 'U13', kickoff_at: '2026-03-14T14:00:00Z', is_home: false, home_score: 1, away_score: 3 }
const dates = upcomingDates({
  fixtures: [{ id: 'f', department_id: 'fussball', team_id: null, opponent_name: 'FC', own_team_label: null, kickoff_at: '2026-03-21T14:00:00Z', kickoff_time_confirmed: true, venue_name: null, is_home: true }],
  events: [{ id: 'e', department_id: null, team_id: null, title: 'Sommerfest', starts_at: '2026-03-22T10:00:00Z', all_day: true, location_name: null }],
}, 'Europe/Berlin')

describe('postOccasions', () => {
  it('lists played matches with the own score first, then the next dates', () => {
    expect(postOccasions([played], dates, 'Europe/Berlin').map(({ title, detail, action, path }) => [title, detail, action, path])).toEqual([
      ['U13 gegen TuS', 'Sa., 14. März, 3:1', 'Berichten', `/erstellen?fixtureId=${ID}`],
      ['Spiel gegen FC', 'Sa., 21. März, 15:00, zu Hause', 'Ankündigen', '/erstellen?fixtureId=f'],
      ['Sommerfest', 'So., 22. März', 'Einladen', '/erstellen?clubEventId=e'],
    ])
  })
})

describe('occasionLink', () => {
  const club = { organizationId: 'verein', organizationName: 'SV', organizationRoles: [], departments: [{ id: 'fussball', name: 'Fußball', roles: [], teams: [{ id: 'u13', name: 'U13', roles: ['team_editor'] }] }] } as unknown as SessionScope
  const [match, announcement, event] = postOccasions([played], dates, 'Europe/Berlin')
  const all = () => true

  it('stays in the selected group', () => {
    expect(occasionLink(match!, club, { organizationId: 'verein', departmentId: 'fussball', teamId: null }, all)).toBe(match!.path)
  })

  it('changes to the group of the match at club level, because a match always belongs to a department', () => {
    const scope = { organizationId: 'verein', departmentId: null, teamId: null }
    expect(occasionLink(match!, club, scope, all)).toMatch(/^\/erstellen\?fixtureId=.*&verein=verein&bereich=.*u13/)
    expect(occasionLink(announcement!, club, scope, all)).toMatch(/bereich=.*fussball/)
    expect(occasionLink(event!, club, scope, all)).toBe(event!.path)
  })

  it('leaves a selected group the occasion does not belong to', () => {
    const handball = { organizationId: 'verein', departmentId: 'handball', teamId: null }
    const otherTeam = { organizationId: 'verein', departmentId: 'fussball', teamId: 'u15' }
    expect(occasionLink(match!, club, handball, all)).toMatch(/bereich=.*u13/)
    expect(occasionLink(match!, club, otherTeam, all)).toMatch(/bereich=.*u13/)
    // Ein Spiel ohne Mannschaft passt nicht in eine Mannschaft, ein Termin der Abteilung schon.
    expect(occasionLink(announcement!, club, otherTeam, all)).toMatch(/bereich=.*fussball/)
    expect(occasionLink({ ...event!, departmentId: 'fussball' }, club, otherTeam, all)).toBe(event!.path)
    expect(occasionLink(event!, club, handball, all)).toBe(event!.path)
    expect(occasionLink(match!, club, handball, (target) => target.departmentId === 'handball')).toBeNull()
  })

  it('offers nothing the person may not write', () => {
    const scope = { organizationId: 'verein', departmentId: null, teamId: null }
    expect(occasionLink(match!, club, scope, (target) => target.teamId === null)).toBeNull()
    expect(occasionLink({ ...match!, departmentId: 'handball' }, club, scope, all)).toBeNull()
  })
})
