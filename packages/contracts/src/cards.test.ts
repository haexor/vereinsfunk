import { describe, expect, it } from 'vitest'
import { parseCardContent } from './cards.js'

const player = {
  name: 'Kim Beispiel',
  position: 'ST',
  attributes: [80, 70, 60, 75, 30, 65],
  rating: { value: 74, manual: false },
  photo: null,
  frameId: null,
}
const coach = { name: 'Kim Beispiel', roleTitle: 'Cheftrainer', since: 2019, photo: null, frameId: null }

describe('parseCardContent', () => {
  it('accepts a player card and a coach card', () => {
    expect(parseCardContent('player', player)).toEqual(player)
    expect(parseCardContent('coach', coach)).toEqual(coach)
  })

  it('rejects a name outside 1 to 40 characters', () => {
    expect(() => parseCardContent('player', { ...player, name: ' ' })).toThrow()
    expect(() => parseCardContent('player', { ...player, name: 'x'.repeat(41) })).toThrow()
  })

  it('requires six whole attributes from 1 to 99', () => {
    for (const attributes of [[1, 2, 3, 4, 5], [0, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 100], [1.5, 2, 3, 4, 5, 6]])
      expect(() => parseCardContent('player', { ...player, attributes })).toThrow()
  })

  it('allows an occasion line of at most 40 characters on occasion cards only', () => {
    expect(parseCardContent('top_scorer', { ...player, occasionLine: '21 Tore' })).toMatchObject({ occasionLine: '21 Tore' })
    expect(() => parseCardContent('top_scorer', { ...player, occasionLine: 'x'.repeat(41) })).toThrow()
    expect(() => parseCardContent('player', { ...player, occasionLine: '21 Tore' })).toThrow()
  })

  it('keeps player values off role cards and role fields off player cards', () => {
    expect(() => parseCardContent('staff', { ...coach, attributes: player.attributes })).toThrow()
    expect(() => parseCardContent('player', { ...player, roleTitle: 'Cheftrainer' })).toThrow()
  })
})
