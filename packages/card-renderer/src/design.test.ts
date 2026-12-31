import { contrastRatio } from '@vereinsfunk/domain'
import { describe, expect, it } from 'vitest'
import { cardDesign } from './design.js'

const club = { primary: '#0f4a30', accent: '#caff4a' }

describe('cardDesign', () => {
  it('gives every tier, occasion and role its own effect', () => {
    const keys = [
      ...(['bronze', 'silver', 'gold'] as const).map((tier) => cardDesign('player', tier, club).effect),
      ...(['new_signing', 'man_of_match', 'top_scorer', 'jubilee', 'season_end', 'coach', 'staff'] as const)
        .map((type) => cardDesign(type, 'gold', club).effect),
    ]
    expect(new Set(keys).size).toBe(10)
  })

  it('labels occasions and roles but not the tiers', () => {
    expect(cardDesign('player', 'gold', club).label).toBeNull()
    expect(cardDesign('top_scorer', 'gold', club).label).toBe('TORSCHÜTZENKÖNIG')
  })

  it('uses the club colours, except where the effect brings its own', () => {
    expect(cardDesign('jubilee', 'gold', club)).toMatchObject({ primary: club.primary, accent: club.accent, glow: club.accent })
    const other = cardDesign('top_scorer', 'gold', { primary: '#0b3d91', accent: '#58c8ff' })
    expect(other).toMatchObject({ primary: cardDesign('top_scorer', 'gold', club).primary, glow: cardDesign('top_scorer', 'gold', club).glow })
  })

  it('keeps the background dark and the light visible for any club colours', () => {
    for (const [primary, accent] of [['#f4f4f4', '#d00000'], ['#000000', '#000000'], ['#ffffff', '#ffffff'], ['#ffd400', '#0b3d91'], ['#101010', '#1a1a5e']] as const) {
      const design = cardDesign('staff', 'gold', { primary, accent })
      expect(contrastRatio('#ffffff', design.primary)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(design.accent, '#000000')).toBeGreaterThanOrEqual(5)
    }
  })

  it('refuses anything that is not a colour', () => {
    expect(() => cardDesign('staff', 'gold', { primary: 'red', accent: '#ffffff' })).toThrow('invalid_color')
  })
})
