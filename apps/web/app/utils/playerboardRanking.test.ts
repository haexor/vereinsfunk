import { describe, expect, it } from 'vitest'
import { assignablePlayers, monthRange, placementBadgeClass, placementRowClass, playerLabel, rankingRange } from './playerboardRanking'

const base = { seasonFrom: '2026-08-01', month: '2026-02', customFrom: '', customTo: '' }

describe('monthRange', () => {
  it('ends on the last day of the month, leap years included', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})

describe('rankingRange', () => {
  it('starts the season at the effective season start', () => {
    expect(rankingRange('season', base)).toEqual({ from: '2026-08-01' })
  })

  it('falls back to the whole time without a season start', () => {
    expect(rankingRange('season', { ...base, seasonFrom: null })).toEqual({})
    expect(rankingRange('all', base)).toEqual({})
  })

  it('passes only the bounds a custom range sets', () => {
    expect(rankingRange('custom', { ...base, customFrom: '2026-09-01' })).toEqual({ from: '2026-09-01' })
    expect(rankingRange('custom', { ...base, customFrom: '2026-09-01', customTo: '2026-09-30' })).toEqual({ from: '2026-09-01', to: '2026-09-30' })
  })

  it('covers a whole month', () => {
    expect(rankingRange('month', base)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })
})

describe('placement colours', () => {
  it('gives gold, silver and bronze to places one to three and nothing to the rest', () => {
    const badges = [1, 2, 3].map(placementBadgeClass)
    expect(new Set(badges).size).toBe(3)
    expect(badges).not.toContain(placementBadgeClass(4))
    expect(placementBadgeClass(7)).toBe(placementBadgeClass(4))
    expect(new Set([1, 2, 3].map(placementRowClass)).size).toBe(3)
    expect(placementRowClass(4)).toBe('')
  })
})

describe('playerLabel', () => {
  it('prefixes the jersey number and leaves it out when there is none', () => {
    expect(playerLabel({ jerseyNumber: 7, firstName: 'Max', lastName: 'Muster' })).toBe('#7 Max Muster')
    expect(playerLabel({ jerseyNumber: null, firstName: 'Max', lastName: 'Muster' })).toBe('Max Muster')
  })
})

describe('assignablePlayers', () => {
  const roster = [{ id: 'active', active: true }, { id: 'left', active: false }, { id: 'left-too', active: false }]

  it('keeps the assigned player selectable after leaving the squad', () => {
    expect(assignablePlayers(roster, 'left').map((player) => player.id)).toEqual(['active', 'left'])
  })

  it('offers only active players for an open number', () => {
    expect(assignablePlayers(roster, null).map((player) => player.id)).toEqual(['active'])
  })
})
