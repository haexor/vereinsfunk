import type { PlayerboardVeoMatch } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { categoryLabel, formatStatValue, matchDayLabel, matchOutcome, openJerseys, ownTeamTotals, personIdLookup, PLAYER_STAT_ORDER, playerSeasonRows, scoreLabel, scoreToneClass, seasonRecord, statLabel, teamStatsByCategory, veoSeasonMatches } from './playerboardVeo'

const stat = (teamAssociation: 'own' | 'opponent', statType: string, value: number, category = 'attacking') => ({ teamAssociation, statType, category, value })

describe('playerboardVeo', () => {
  it('labels and formats Veo values with units, playing time in minutes', () => {
    expect(statLabel('top_speed_kmh')).toBe('Höchstgeschw.')
    expect(statLabel('football_pass_accuracy_total')).toBe('pass accuracy')
    expect(formatStatValue('seconds_played_total', 4140)).toBe('69 min')
    expect(formatStatValue('distance_total_meters', 2382)).toBe('2.382 m')
    expect(formatStatValue('top_speed_kmh', 27.84)).toBe('27,8 km/h')
    expect(formatStatValue('sprints_total', 4)).toBe('4')
  })

  it('names duels, interceptions and loose ball recoveries like Veo and knows the new player groups', () => {
    expect(statLabel('football_duel_total')).toBe('Zweikämpfe')
    expect(statLabel('football_interception_total')).toBe('Abfangen')
    expect(statLabel('football_loose_total')).toBe('Ballgewinne (loser Ball)')
    expect(statLabel('football_passes_completed_total')).toBe('Angekommene Pässe')
    expect(categoryLabel('distribution')).toBe('Verteilung')
    expect(categoryLabel('general')).toBe('Allgemein')
  })

  it('keeps all stored Veo player metrics visible to the table', () => {
    expect(PLAYER_STAT_ORDER).toEqual(expect.arrayContaining([
      'matches_total', 'football_assist_total', 'football_passes_completed_total', 'football_save_total',
    ]))
  })

  it('counts wins, draws and losses only for matches with a final score', () => {
    const matches = [
      { ownScore: 3, opponentScore: 1, teamStats: [] },
      { ownScore: 2, opponentScore: 2, teamStats: [] },
      { ownScore: 0, opponentScore: 1, teamStats: [] },
      { ownScore: null, opponentScore: null, teamStats: [] },
    ]
    expect(seasonRecord(matches)).toEqual({ games: 3, wins: 1, draws: 1, losses: 1, goalsFor: 5, goalsAgainst: 4 })
    expect(scoreLabel(matches[3]!)).toBe('–')
    expect(matchOutcome(matches[0]!)).toBe('win')
    expect(matchOutcome(matches[2]!)).toBe('loss')
  })

  it('pairs own and opponent values per category and sums the own side over the season', () => {
    const stats = [stat('own', 'football_goal_total', 2), stat('opponent', 'football_goal_total', 1), stat('own', 'football_foul_total', 3, 'discipline')]
    expect(teamStatsByCategory(stats)).toEqual([
      { category: 'attacking', rows: [{ statType: 'football_goal_total', own: 2, opponent: 1 }] },
      { category: 'discipline', rows: [{ statType: 'football_foul_total', own: 3, opponent: null }] },
    ])
    expect(ownTeamTotals([{ ownScore: 2, opponentScore: 1, teamStats: stats }, { ownScore: 1, opponentScore: 0, teamStats: [stat('own', 'football_goal_total', 1)] }]))
      .toEqual([{ statType: 'football_goal_total', value: 3 }, { statType: 'football_foul_total', value: 3 }])
  })

  it('sums player values, keeps the top speed maximum and averages the mean speed', () => {
    const player = (value: number, top: number, average: number) => ({
      key: 'p1', label: '#7 Anton Test', jerseyNumber: 7,
      stats: [
        { statType: 'sprints_total', category: 'physical', value },
        { statType: 'top_speed_kmh', category: 'physical', value: top },
        { statType: 'average_speed_kmh', category: 'physical', value: average },
      ],
    })
    const rows = playerSeasonRows([
      { players: [player(3, 25, 6), { key: 'p2', label: '#4', jerseyNumber: 4, stats: [] }] },
      { players: [player(5, 28, 8)] },
    ])
    expect(rows).toEqual([{ key: 'p1', label: '#7 Anton Test', jerseyNumber: 7, games: 2, values: { sprints_total: 8, top_speed_kmh: 28, average_speed_kmh: 7 } }])
  })

  it('keeps the person id of a season row for the profile link and leaves it out when unknown', () => {
    const row = (key: string, personId?: string) => ({ key, label: key, jerseyNumber: 1, ...(personId ? { personId } : {}), stats: [{ statType: 'sprints_total', category: 'physical', value: 1 }] })
    const rows = playerSeasonRows([{ players: [row('p1', 'person-1'), row('p2')] }, { players: [row('p1', 'person-1')] }])
    expect(rows.find((entry) => entry.key === 'p1')?.personId).toBe('person-1')
    expect(rows.find((entry) => entry.key === 'p2')).not.toHaveProperty('personId')
  })

  it('keeps only assigned jersey numbers for the season and links them to the person when the squad is known', () => {
    const playerId = '53000000-1000-4000-8000-000000000001'
    const personId = '58000000-1000-4000-8000-000000000001'
    const stats = [{ statType: 'sprints_total', category: 'physical', value: 4 }]
    const match: PlayerboardVeoMatch = {
      fixtureId: '57000000-1000-4000-8000-000000000001', kickoffAt: '2026-09-01T10:00:00Z', opponentName: 'TSV', isHome: true,
      ownScore: 2, opponentScore: 1, teamStats: [],
      players: [
        { jerseyNumber: 7, playerId, name: 'Mia K.', matchedManually: false, stats },
        { jerseyNumber: 12, playerId: null, name: null, matchedManually: false, stats },
      ],
    }

    expect(veoSeasonMatches([match], [{ id: playerId, directoryPersonId: personId }])[0]!.players)
      .toEqual([{ key: playerId, label: 'Mia K.', jerseyNumber: 7, personId, stats }])
    expect(veoSeasonMatches([match], [])[0]!.players).toEqual([{ key: playerId, label: 'Mia K.', jerseyNumber: 7, stats }])
    expect(personIdLookup([{ id: playerId, directoryPersonId: personId }])(null)).toEqual({})
  })
})

describe('matchDayLabel', () => {
  const match = { kickoffAt: '2026-10-31T23:30:00.000Z', isHome: false }

  it('names the day in the club time zone and the side', () => {
    expect(matchDayLabel(match, 'Europe/Berlin')).toBe('So., 1. November 2026 · Auswärts')
    expect(matchDayLabel({ ...match, isHome: true }, 'Europe/Berlin')).toBe('So., 1. November 2026 · Heim')
  })

  it('leaves the side out when it is unknown', () => {
    expect(matchDayLabel({ ...match, isHome: null }, 'Europe/Berlin')).toBe('So., 1. November 2026')
  })
})

describe('openJerseys', () => {
  const player = (jerseyNumber: number, playerId: string | null) => ({ jerseyNumber, playerId })

  it('zaehlt jede offene Nummer einmal und nennt das erste Spiel mit einer', () => {
    expect(openJerseys([
      { fixtureId: 'a', players: [player(7, 'p1')] },
      { fixtureId: 'b', players: [player(12, null), player(4, null)] },
      { fixtureId: 'c', players: [player(12, null)] },
    ])).toEqual({ count: 2, fixtureId: 'b' })
  })

  // Ein geloeschter Spieler laesst seine Nummern mit matched_manually = true zurueck.
  it('zaehlt auch von Hand gesetzte Nummern ohne Spieler als offen', () => {
    const manual = { ...player(12, null), matchedManually: true }
    expect(openJerseys([{ fixtureId: 'a', players: [manual] }])).toEqual({ count: 1, fixtureId: 'a' })
  })
})

describe('scoreToneClass', () => {
  it('faerbt Sieg, Niederlage und alles andere mit Tokens', () => {
    expect(scoreToneClass({ ownScore: 3, opponentScore: 1 })).toBe('bg-success/15 text-success')
    expect(scoreToneClass({ ownScore: 0, opponentScore: 2 })).toBe('bg-warning/15 text-warning')
    expect(scoreToneClass({ ownScore: 2, opponentScore: 2 })).toBe('bg-muted text-ink')
    expect(scoreToneClass({ ownScore: null, opponentScore: null })).toBe('bg-muted text-ink')
  })
})
