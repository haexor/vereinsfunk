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

  it('squeezes a long name into its zone and leaves a short one alone', () => {
    expect(renderCard({ ...input, content: { ...content, name: 'Maximiliane-Alexandra Freifrau Zu Hoch' } })).toContain('textLength="880"')
    expect(renderCard(input)).not.toContain('textLength="880"')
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
