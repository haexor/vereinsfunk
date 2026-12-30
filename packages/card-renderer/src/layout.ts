import type { CardContent } from '@vereinsfunk/contracts'
import { attributeLabels } from './rating.js'
import { embedded, text } from './svg.js'

export const CARD_WIDTH = 1000
export const CARD_HEIGHT = 1400

// Eigene Kartenform: zwei gekappte und zwei gerundete Ecken.
export const OUTLINE = 'M60 0 H860 L1000 140 V1340 Q1000 1400 940 1400 H140 L0 1260 V60 Q0 0 60 0 Z'

export interface CardPhoto {
  href: string
  x: number
  y: number
  scale: number
}

/** Foto in der oberen Flaeche, um deren Mitte skaliert und dann verschoben. */
export function photoLayer(photo: CardPhoto | null | undefined, ink: string): string {
  if (!photo)
    return `<g data-part="placeholder" fill="${ink}" opacity="0.28"><circle cx="500" cy="390" r="170"/><path d="M180 930 C190 700 330 600 500 600 S810 700 820 930 Z"/></g>`
  return `<image href="${embedded(photo.href)}" x="50" y="40" width="900" height="900" preserveAspectRatio="xMidYMax meet"`
    + ` transform="translate(${500 + photo.x} ${490 + photo.y}) scale(${photo.scale}) translate(-500 -490)"/>`
}

export function ratingBlock(content: CardContent, ink: string): string {
  if (!content.rating || !content.position) return ''
  return text(String(content.rating.value), { x: 160, y: 205, size: 180, fill: ink, weight: 800 })
    + text(content.position, { x: 160, y: 290, size: 68, fill: ink })
}

export function crestLayer(href: string | null | undefined): string {
  return href ? `<image href="${embedded(href)}" x="750" y="120" width="190" height="190" preserveAspectRatio="xMidYMid meet"/>` : ''
}

/** Sechs Werte in zwei Reihen oder, bei Rollenkarten, Funktion und "seit". */
export function detailBlock(content: CardContent, ink: string): string {
  if (content.roleTitle !== undefined)
    return text(content.roleTitle, { x: 500, y: 1165, size: 64, fill: ink, weight: 500, maxWidth: 880 })
      + (content.since ? text(`seit ${content.since}`, { x: 500, y: 1260, size: 48, fill: ink, weight: 500 }) : '')
  if (!content.position || !content.attributes) return ''
  return attributeLabels(content.position)
    .map(({ short }, index) => {
      const x = 180 + (index % 3) * 320
      const y = 1140 + Math.floor(index / 3) * 110
      return text(String(content.attributes![index]), { x: x - 8, y, size: 78, fill: ink, weight: 800, anchor: 'end' })
        + text(short, { x: x + 8, y, size: 46, fill: ink, weight: 500, anchor: 'start' })
    })
    .join('')
}
