import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { defaultGroup, emptyForm, entryBody, entryErrorText, formFromOccasion, manageableGroups } from './calendarEntry'
import { ApiRequestError } from './apiClient'

const club = {
  organizationId: 'verein', organizationName: 'SV', organizationRoles: [],
  departments: [{ id: 'fussball', name: 'Fußball', roles: [], teams: [{ id: 'u13', name: 'U13', roles: ['team_manager'] }, { id: 'u15', name: 'U15', roles: [] }] }],
} as unknown as SessionScope
const owner = { ...club, organizationRoles: ['organization_owner'] } as unknown as SessionScope

describe('manageableGroups', () => {
  it('offers a trainer only the own team', () => {
    expect(manageableGroups(club, null, 'fixture.manage')).toEqual([{ value: 'team:fussball:u13', label: 'U13', departmentId: 'fussball', teamId: 'u13' }])
  })

  it('offers the club for dates only, never for matches', () => {
    expect(manageableGroups(owner, null, 'event.manage').map((group) => group.label)).toEqual(['SV (ganzer Verein)', 'Fußball', 'U13', 'U15'])
    expect(manageableGroups(owner, null, 'fixture.manage').map((group) => group.label)).toEqual(['Fußball', 'U13', 'U15'])
  })

  it('starts with the selected group and falls back to the first one below it', () => {
    const groups = manageableGroups(owner, null, 'fixture.manage')
    expect(defaultGroup(groups, { departmentId: 'fussball', teamId: 'u15' })).toBe('team:fussball:u15')
    expect(defaultGroup(groups, { departmentId: null, teamId: null })).toBe('department:fussball')
    expect(defaultGroup([], { departmentId: null, teamId: null })).toBe('')
  })
})

describe('entryBody', () => {
  it('turns the form of a match into the request, with the score from the own side', () => {
    const form = { ...emptyForm('team:fussball:u13', '2027-03-13'), name: ' TuS ', place: '', time: '14:00', side: 'away' as const, ownScore: '3', opponentScore: '1' }
    expect(entryBody('spiel', form)).toEqual({ departmentId: 'fussball', teamId: 'u13', opponentName: 'TuS', isHome: false, venueName: null, date: '2027-03-13', time: '14:00', ownScore: 3, opponentScore: 1 })
  })

  it('leaves out what a match without a date cannot have', () => {
    expect(entryBody('spiel', { ...emptyForm('department:fussball', ''), name: 'TuS', time: '14:00' })).toMatchObject({ teamId: null, date: null, time: null, ownScore: null, opponentScore: null, isHome: true })
  })

  it('turns the form of a date into the request', () => {
    const form = { ...emptyForm('organization', '2027-03-10'), name: 'Camp', place: 'Halle', lastDate: '2027-03-10' }
    expect(entryBody('termin', form)).toEqual({ departmentId: null, teamId: null, title: 'Camp', locationName: 'Halle', date: '2027-03-10', lastDate: null, time: null })
  })
})

describe('formFromOccasion', () => {
  const fixture = { id: 'f', department_id: 'fussball', team_id: 'u13', opponent_name: 'TuS', own_team_label: null, kickoff_at: '2027-03-13T13:00:00Z', kickoff_time_confirmed: true, venue_name: 'Platz', is_home: false, status: 'played' as const, home_score: 1, away_score: 3 }
  const event = { id: 'e', department_id: null, team_id: null, title: 'Camp', starts_at: '2027-03-26T23:00:00Z', ends_at: '2027-03-29T22:00:00Z', all_day: true, location_name: null, status: 'scheduled' as const }

  it('shows a match in the time zone of the club and from the own side', () => {
    expect(formFromOccasion('spiel', fixture, 'Europe/Berlin')).toEqual({ group: 'team:fussball:u13', name: 'TuS', place: 'Platz', date: '2027-03-13', lastDate: '', time: '14:00', side: 'away', ownScore: '3', opponentScore: '1' })
    expect(formFromOccasion('spiel', { ...fixture, kickoff_time_confirmed: false }, 'Europe/Berlin').time).toBe('')
  })

  it('shows a date of several days with its last day', () => {
    expect(formFromOccasion('termin', event, 'Europe/Berlin')).toMatchObject({ group: 'organization', date: '2027-03-27', lastDate: '2027-03-29', time: '' })
  })
})

describe('Spiel mit offenem Spielort oder ohne Datum', () => {
  const row = { id: 'f', department_id: 'fussball', team_id: null, opponent_name: 'TuS', own_team_label: null, kickoff_at: null, kickoff_time_confirmed: true, venue_name: null, is_home: null, status: 'played' as const, home_score: 1, away_score: 3 }

  it('erfindet kein Heimspiel und behaelt das Ergebnis', () => {
    const form = formFromOccasion('spiel', row, 'Europe/Berlin')
    expect(form).toMatchObject({ side: '', ownScore: '1', opponentScore: '3' })
    expect(entryBody('spiel', form)).toMatchObject({ isHome: null, date: null, ownScore: 1, opponentScore: 3 })
  })
})

describe('entryErrorText', () => {
  it('says why it did not work', () => {
    expect(entryErrorText(new ApiRequestError('entry_in_use', 409))).toContain('stattdessen ab')
    expect(entryErrorText(new ApiRequestError('managed_by_source', 409))).toContain('Datenquelle')
    expect(entryErrorText(new ApiRequestError('group_locked', 409))).toContain('Gruppe')
    expect(entryErrorText(new ApiRequestError('already_saved', 409))).toContain('schon gespeichert')
    expect(entryErrorText(new ApiRequestError('forbidden', 403))).toContain('Berechtigung')
    expect(entryErrorText(new Error('offline'))).toContain('noch einmal')
  })
})
