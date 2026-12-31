import type { CardContent } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { cardText } from './textLayout.js'

// Feste Breite je Zeichen, damit die Tests ohne Schrift auskommen.
const measure = (text: string, size: number) => text.length * size * 0.6
const player: CardContent = {
  name: 'Kim Beispiel', position: 'ST', attributes: [84, 81, 68, 79, 41, 72], rating: { value: 78, manual: false }, photo: null, frameId: null,
}
const texts = (content: CardContent) => cardText(content, null, measure).map((line) => line.text)

describe('cardText', () => {
  it('shows name, rating, position and all six values', () => {
    expect(texts(player)).toEqual(['78', 'ST', 'Kim Beispiel', '84', 'TEM', '81', 'SCH', '68', 'PAS', '79', 'DRI', '41', 'VER', '72', 'KÖR'])
  })

  it('labels the values of a keeper differently', () => {
    expect(texts({ ...player, position: 'TW' })).toContain('HEC')
  })

  it('shows function and year on role cards', () => {
    const role: CardContent = { name: 'Alex Muster', roleTitle: 'Cheftrainer', since: 2019, photo: null, frameId: null }
    expect(cardText(role, 'TRAINERTEAM', measure).map((line) => line.text)).toEqual(['Alex Muster', 'Cheftrainer', 'seit 2019', 'TRAINERTEAM'])
    expect(texts({ ...role, since: undefined })).toEqual(['Alex Muster', 'Cheftrainer'])
  })

  it('breaks a long name into two lines of similar length', () => {
    const lines = texts({ ...player, name: 'Maximiliane Freifrau Zu Hohenbeispiel' })
    expect(lines).toContain('Maximiliane Freifrau')
    expect(lines).toContain('Zu Hohenbeispiel')
  })

  it('keeps every line inside the card', () => {
    const long: CardContent = { ...player, name: 'Wolfeschlegelsteinhausenbergerdorffxxxxx', occasionLine: 'W'.repeat(40) }
    const role: CardContent = { name: 'W'.repeat(40), roleTitle: 'W'.repeat(40), photo: null, frameId: null }
    for (const line of [...cardText(long, 'JUBILÄUM', measure), ...cardText(role, 'TRAINERTEAM', measure)])
      expect(Math.min(measure(line.text, line.size), line.maxWidth ?? Infinity)).toBeLessThanOrEqual(880)
  })

  it('makes a long occasion line smaller before squeezing it', () => {
    const size = (occasionLine: string) => cardText({ ...player, occasionLine }, 'JUBILÄUM', measure).find((line) => line.text === occasionLine)!.size
    expect(size('100 Spiele')).toBeGreaterThan(size('3:1 gegen SV Nordstadt am Sonntag'))
  })
})
