import { describe, expect, it } from 'vitest'
import { attributeLabels, cardTier, suggestRating } from './rating.js'

const values = [80, 70, 60, 50, 40, 30]

describe('suggestRating', () => {
  it('weights the attributes by position group', () => {
    expect(suggestRating('TW', values)).toBe(57)
    expect(suggestRating('IV', values)).toBe(48)
    expect(suggestRating('ST', values)).toBe(62)
    expect(suggestRating('ZM', values)).toBe(57)
  })
})

describe('cardTier', () => {
  it('splits at 65 and 75', () => {
    expect([64, 65, 74, 75].map(cardTier)).toEqual(['bronze', 'silver', 'silver', 'gold'])
  })
})

describe('attributeLabels', () => {
  it('uses keeper labels for TW only', () => {
    expect(attributeLabels('TW').map((label) => label.short)).toEqual(['HEC', 'FAN', 'ABS', 'REF', 'TEM', 'STE'])
    expect(attributeLabels('ST').map((label) => label.short)).toEqual(['TEM', 'SCH', 'PAS', 'DRI', 'VER', 'KÖR'])
  })
})
