import type { CardContent, CardType } from '@vereinsfunk/contracts'
import { cardDesign } from './designs/index.js'
import { CARD_HEIGHT, CARD_WIDTH, crestLayer, detailBlock, OUTLINE, photoLayer, ratingBlock, type CardPhoto } from './layout.js'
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
  const id = `card-${design.key}-${design.top.slice(1)}-${design.panel.slice(1)}`

  const background = custom
    ? `<image href="${custom}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#${id}-bg)"/>${design.motif(design.key === 'gold' || design.key === 'silver' || design.key === 'bronze' ? '#ffffff' : club.accent)}`
  const panel = custom
    ? ''
    : `<rect y="640" width="${CARD_WIDTH}" height="300" fill="url(#${id}-fade)"/><rect y="940" width="${CARD_WIDTH}" height="460" fill="${design.panel}"/>`
      + `<rect y="936" width="${CARD_WIDTH}" height="8" fill="${design.highlight}"/>`
  const ribbon = design.label
    ? `<rect x="190" y="905" width="620" height="70" rx="35" fill="${design.highlight}"/>`
      + text(design.label, { x: 500, y: 954, size: 40, fill: readableOn(design.highlight), spacing: 3, maxWidth: 560 })
    : ''
  const font = input.fontHref
    ? `@font-face{font-family:'VfCard';src:url(${embedded(input.fontHref)}) format('woff2');font-weight:300 800}`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" data-design="${design.key}" font-family="VfCard, 'Space Grotesk', sans-serif" role="img">`
    + `<defs><style>${font}</style><clipPath id="${id}-clip"><path d="${OUTLINE}"/></clipPath>`
    + `<linearGradient id="${id}-bg" x1="0" y1="0" x2="0.4" y2="1"><stop stop-color="${design.top}"/><stop offset="0.75" stop-color="${design.bottom}"/></linearGradient>`
    + `<linearGradient id="${id}-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${design.panel}" stop-opacity="0"/><stop offset="1" stop-color="${design.panel}"/></linearGradient></defs>`
    + `<g clip-path="url(#${id}-clip)">${background}${photoLayer(input.photo, topInk)}${panel}</g>`
    + ratingBlock(content, topInk)
    + crestLayer(input.crestHref)
    + ribbon
    + text(content.name, { x: 500, y: design.label ? 1055 : 1035, size: 80, fill: ink, weight: 800, maxWidth: 880 })
    + detailBlock(content, ink)
    + (content.occasionLine ? text(content.occasionLine, { x: 500, y: 1360, size: 40, fill: ink, weight: 500, maxWidth: 820 }) : '')
    + `</svg>`
}
