import type { CardContent } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { renderCard, type RenderCardInput } from './renderCard.js'

const content: CardContent = {
  name: 'Kim Beispiel',
  position: 'ST',
  attributes: [80, 70, 60, 75, 30, 65],
  rating: { value: 76, manual: false },
  photo: null,
  frameId: null,
}
const input: RenderCardInput = { type: 'player', content, primaryColor: '#163a2c', accentColor: '#caff4a' }
const png = 'data:image/png;base64,AAAA'

describe('renderCard', () => {
  it('draws name, rating, position and all attributes', () => {
    const svg = renderCard(input)
    for (const text of ['Kim Beispiel', '>76<', '>ST<', '>TEM<', '>80<', '>KÖR<', '>65<']) expect(svg).toContain(text)
  })

  it('escapes text from inputs', () => {
    const svg = renderCard({ ...input, content: { ...content, name: '<script>"&' } })
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&lt;script&gt;&quot;&amp;')
  })

  it('breaks a long name into two lines and squeezes only a single long word', () => {
    const named = (name: string) => renderCard({ ...input, content: { ...content, name } })
    const long = named('Maximiliane Freifrau Zu Hohenbeispiel')
    expect(long).toContain('>Maximiliane Freifrau<')
    expect(long).toContain('>Zu Hohenbeispiel<')
    expect(long).not.toContain('textLength')
    expect(named('Wolfeschlegelsteinhausenbergerdorff')).toContain('textLength="880"')
    expect(named('Kim Beispiel')).toContain('>Kim Beispiel<')
  })

  it('sparkles more the higher the tier and keeps the rating readable', () => {
    const sparkles = (value: number) => renderCard({ ...input, content: { ...content, rating: { value, manual: true } } }).split('data-part="sparkle"').length - 1
    expect(sparkles(60)).toBeGreaterThan(0)
    expect(sparkles(70)).toBeGreaterThan(sparkles(60))
    expect(sparkles(80)).toBeGreaterThan(sparkles(70))
    // Motiv und Glitzer laufen hinter der Zahl aus.
    expect(renderCard({ ...input, type: 'season_end' })).toMatch(/mask="url\(#[^)]+-calm\)"/)
  })

  it('draws the same card every time, without filters, and leaves an own frame untouched', () => {
    expect(renderCard(input)).toBe(renderCard(input))
    // Filter zeichnet Safari im PNG anders als in der Vorschau.
    expect(renderCard(input)).not.toContain('<filter')
    expect(renderCard({ ...input, frameHref: png })).not.toContain('data-part="sparkle"')
  })

  it('separates the gradients of clubs with different colours', () => {
    const id = (accentColor: string) => /clipPath id="([^"]+)"/.exec(renderCard({ ...input, accentColor }))?.[1]
    expect(id('#caff4a')).not.toBe(id('#ff0000'))
  })

  it('refuses anything that is not embedded or not a colour', () => {
    expect(() => renderCard({ ...input, crestHref: 'https://example.org/crest.png' })).toThrow()
    expect(() => renderCard({ ...input, frameHref: 'blob:abc' })).toThrow()
    expect(() => renderCard({ ...input, primaryColor: 'red" onload="x' })).toThrow()
  })

  it('shows a placeholder without a photo and the photo with one', () => {
    expect(renderCard(input)).toContain('data-part="placeholder"')
    const svg = renderCard({ ...input, photo: { href: png, x: 0, y: 0, scale: 1 } })
    expect(svg).toContain(`href="${png}"`)
    expect(svg).not.toContain('data-part="placeholder"')
  })

  it('gives every card type its own look and role cards no values', () => {
    const occasions = ['new_signing', 'man_of_match', 'top_scorer', 'jubilee', 'season_end'] as const
    const role: CardContent = { name: 'Kim', roleTitle: 'Cheftrainer', since: 2019, photo: null, frameId: null }
    const cards = [
      ...[60, 70, 80].map((value) => renderCard({ ...input, content: { ...content, rating: { value, manual: true } } })),
      ...occasions.map((type) => renderCard({ ...input, type })),
      renderCard({ ...input, type: 'coach', content: role }),
      renderCard({ ...input, type: 'staff', content: role }),
    ]
    expect(new Set(cards.map((svg) => /data-design="([a-z_]+)"/.exec(svg)?.[1])).size).toBe(10)
    expect(cards.at(-1)).toContain('seit 2019')
    expect(cards.at(-1)).not.toContain('>TEM<')
  })
})
