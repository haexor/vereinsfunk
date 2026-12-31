// Probeblatt aller Designs zum Ansehen: CARD_SAMPLES_DIR=<Ordner> pnpm exec vitest run samples
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CardContent, CardType } from '@vereinsfunk/contracts'
import { it } from 'vitest'
import { renderCard } from './renderCard.js'

const directory = process.env.CARD_SAMPLES_DIR

it.skipIf(!directory)('writes a sample sheet with every design', () => {
  const font = readFileSync(new URL('../../../apps/web/public/fonts/space-grotesk/space-grotesk.woff2', import.meta.url))
  const fontHref = `data:font/woff2;base64,${font.toString('base64')}`
  const crest = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 8H90V50Q90 82 50 96Q10 82 10 50Z" fill="#163a2c" stroke="#fff" stroke-width="6"/><path d="M50 24 57 43H77L61 55 67 75 50 63 33 75 39 55 23 43H43Z" fill="#caff4a"/></svg>'
  const crestHref = `data:image/svg+xml;base64,${Buffer.from(crest).toString('base64')}`
  const player: CardContent = {
    name: 'Kim Beispiel', position: 'ST', attributes: [84, 81, 68, 79, 41, 72], rating: { value: 78, manual: true }, photo: null, frameId: null,
  }
  const role: CardContent = { name: 'Alex Muster', roleTitle: 'Cheftrainer', since: 2019, photo: null, frameId: null }
  const rated = (value: number): CardContent => ({ ...player, rating: { value, manual: true } })
  const samples: [CardType, CardContent][] = [
    ['player', rated(62)], ['player', rated(71)], ['player', rated(78)],
    ['new_signing', { ...player, occasionLine: 'Willkommen zur Saison 2026/27' }],
    ['man_of_match', { ...player, occasionLine: '3:1 gegen SV Nordstadt' }],
    ['top_scorer', { ...player, occasionLine: '27 Tore' }],
    ['jubilee', { ...player, name: 'Maximiliane Freifrau Zu Hohenbeispiel', occasionLine: '100 Spiele' }],
    ['season_end', { ...player, position: 'TW', occasionLine: 'Saison 2026/27' }],
    ['coach', role], ['staff', { ...role, roleTitle: 'Betreuerin' }],
  ]
  const clubs = [['#163a2c', '#caff4a'], ['#8f1020', '#ffffff'], ['#0b3d91', '#ffd400'], ['#f4f4f4', '#d00000']] as const
  const cards = clubs.flatMap(([primaryColor, accentColor], index) =>
    // Alle Designs in den ersten Vereinsfarben, danach fuenf in anderen.
    (index === 0 ? samples : samples.slice(2, 7)).map(([type, content]) => renderCard({ type, content, primaryColor, accentColor, crestHref, fontHref })))
  mkdirSync(directory!, { recursive: true })
  writeFileSync(join(directory!, 'cards.html'), `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:20px;background:#777;display:grid;grid-template-columns:repeat(5,300px);gap:20px">${cards.join('')}`)
})
