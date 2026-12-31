import type { CardContent, CardType } from '@vereinsfunk/contracts'
import { cardEffects } from './designs/effects.js'
import { cardDesign } from './designs/index.js'
import { CARD_HEIGHT, CARD_WIDTH, crestLayer, detailBlock, nameBlock, occasionBlock, OUTLINE, PANEL_Y, photoLayer, ratingBlock, type CardPhoto } from './layout.js'
import { cardTier } from './rating.js'
import { color, embedded, readableOn, text } from './svg.js'

export { CARD_HEIGHT, CARD_WIDTH, type CardPhoto }

export interface RenderCardInput {
  type: CardType
  content: CardContent
  primaryColor: string
  accentColor: string
  // Alle Bilder und die Schrift als Data-URL.
  crestHref?: string | null
  photo?: CardPhoto | null
  // Eigener Rahmen des Vereins samt gewaehlter Schriftfarbe.
  frameHref?: string | null
  fontColor?: string | null
  fontHref?: string | null
}

export function renderCard(input: RenderCardInput): string {
  const { type, content } = input
  const club = { primary: color(input.primaryColor), accent: color(input.accentColor) }
  const design = cardDesign(type, cardTier(content.rating?.value ?? 0), club)
  const custom = input.frameHref ? embedded(input.frameHref) : null
  // Auf einem eigenen Rahmen gilt nur die gewaehlte Schriftfarbe.
  const ownInk = custom ? color(input.fontColor ?? '#ffffff') : null
  const ink = ownInk ?? readableOn(design.panel)
  const topInk = ownInk ?? readableOn(design.top)
  // Verlaeufe und Beschnitt brauchen je Aussehen eigene IDs, weil mehrere Karten auf einer Seite stehen.
  const id = `card-${design.key}-${design.top.slice(1)}-${design.highlight.slice(1)}`

  const effects = custom ? null : cardEffects(design.key, id, design.effects, design.shine, OUTLINE)
  // Hinter Gesamtwert und Position laufen Motiv und Glitzer aus.
  const calm = content.rating ? ` mask="url(#${id}-calm)"` : ''

  const background = custom
    ? `<image href="${custom}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#${id}-bg)"/><g${calm}>${design.motif(design.shine)}${effects!.behind}</g>`
  const panel = custom
    ? ''
    : `<rect y="${PANEL_Y - 260}" width="${CARD_WIDTH}" height="260" fill="url(#${id}-fade)"/><rect y="${PANEL_Y}" width="${CARD_WIDTH}" height="${CARD_HEIGHT - PANEL_Y}" fill="${design.panel}"/>`
      + `<rect y="${PANEL_Y - 4}" width="${CARD_WIDTH}" height="8" fill="${design.highlight}"/>${effects!.front}${effects!.edge}`
  const ribbon = design.label
    ? `<rect x="190" y="${PANEL_Y - 35}" width="620" height="70" rx="35" fill="${design.highlight}"/>`
      + text(design.label, { x: 500, y: PANEL_Y + 14, size: 40, fill: readableOn(design.highlight), spacing: 3, maxWidth: 560 })
    : ''
  const font = input.fontHref
    ? `@font-face{font-family:'VfCard';src:url(${embedded(input.fontHref)}) format('woff2');font-weight:300 800}`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" data-design="${design.key}" font-family="VfCard, 'Space Grotesk', sans-serif" role="img">`
    + `<defs><style>${font}</style><clipPath id="${id}-clip"><path d="${OUTLINE}"/></clipPath>`
    + `<linearGradient id="${id}-bg" x1="0" y1="0" x2="0.4" y2="1"><stop stop-color="${design.top}"/><stop offset="0.75" stop-color="${design.bottom}"/></linearGradient>`
    + `<linearGradient id="${id}-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${design.panel}" stop-opacity="0"/><stop offset="1" stop-color="${design.panel}"/></linearGradient>`
    + `<radialGradient id="${id}-spot"><stop stop-opacity="0.85"/><stop offset="0.4" stop-opacity="0.7"/><stop offset="1" stop-opacity="0"/></radialGradient>`
    + `<mask id="${id}-calm" maskUnits="userSpaceOnUse" x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}"><rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="#ffffff"/><circle cx="160" cy="190" r="340" fill="url(#${id}-spot)"/></mask>`
    + `${effects?.defs ?? ''}</defs>`
    + `<g clip-path="url(#${id}-clip)">${background}${photoLayer(input.photo, topInk)}${panel}</g>`
    + ratingBlock(content, topInk)
    + crestLayer(input.crestHref)
    + ribbon
    + nameBlock(content.name, ink)
    + detailBlock(content, ink)
    + occasionBlock(content.occasionLine, ink)
    + `</svg>`
}
