import { describe, expect, it } from 'vitest'
import { playedOnLabel, playerLabels, sceneLabel } from './matchspaceText'

describe('matchspace texts', () => {
  it('counts players whose number cannot be read instead of showing their id', () => {
    expect(playerLabels(['Wir 18', 'Gegner ? (opponent-1003)', 'Wir ? (own-1007)', 'Gegner ? (opponent-1001)']))
      .toEqual(['Wir 18', 'Gegner ohne Nummer (1)', 'Wir ohne Nummer (1)', 'Gegner ohne Nummer (2)'])
  })

  it('names a scene by its minute and, if given, its title', () => {
    expect(sceneLabel({ matchMinute: 49.4, title: null })).toBe('49. Minute')
    expect(sceneLabel({ matchMinute: 7, title: 'Einwurf' })).toBe('7. Minute: Einwurf')
    expect(playedOnLabel('2026-11-01')).toBe('01.11.2026')
  })
})
