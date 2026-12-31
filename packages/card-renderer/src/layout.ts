import type { CardContent } from '@vereinsfunk/contracts'
import { attributeLabels } from './rating.js'
import { embedded, fits, text } from './svg.js'

export const CARD_WIDTH = 1000
export const CARD_HEIGHT = 1400

// Eigene Kartenform: zwei gekappte und zwei gerundete Ecken.
export const OUTLINE = 'M60 0 H860 L1000 140 V1340 Q1000 1400 940 1400 H140 L0 1260 V60 Q0 0 60 0 Z'

// Hier endet das Foto und beginnt das Feld mit Name und Werten.
export const PANEL_Y = 900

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
  return `<image href="${embedded(photo.href)}" x="50" y="20" width="900" height="880" preserveAspectRatio="xMidYMax meet"`
    + ` transform="translate(${500 + photo.x} ${460 + photo.y}) scale(${photo.scale}) translate(-500 -460)"/>`
}

export function ratingBlock(content: CardContent, ink: string): string {
  if (!content.rating || !content.position) return ''
  return text(String(content.rating.value), { x: 160, y: 205, size: 180, fill: ink, weight: 800 })
    + text(content.position, { x: 160, y: 290, size: 68, fill: ink })
}

export function crestLayer(href: string | null | undefined): string {
  return href ? `<image href="${embedded(href)}" x="750" y="120" width="190" height="190" preserveAspectRatio="xMidYMid meet"/>` : ''
}

/** Der Name in einer Zeile; passt er nicht, in zweien, moeglichst gleich lang geteilt. */
export function nameBlock(name: string, ink: string): string {
  const style = { x: 500, fill: ink, weight: 800, maxWidth: 880 }
  const words = name.split(/\s+/)
  if (words.length === 1 || fits(name, 80, 880)) return text(name, { ...style, y: 1035, size: 80 })
  const splits = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')] as const)
  const [first, second] = splits.reduce((best, split) => (Math.max(split[0].length, split[1].length) < Math.max(best[0].length, best[1].length) ? split : best))
  return text(first, { ...style, y: 1000, size: 62 }) + text(second, { ...style, y: 1064, size: 62 })
}

/** Zeile zum Anlass, so gross, wie sie hineinpasst. */
export function occasionBlock(line: string | undefined, ink: string): string {
  if (!line) return ''
  const size = [60, 52, 46].find((candidate) => fits(line, candidate, 780)) ?? 40
  return text(line, { x: 500, y: 1348, size, fill: ink, weight: 600, maxWidth: 780 })
}

/** Sechs Werte in zwei Reihen oder, bei Rollenkarten, Funktion und "seit". */
export function detailBlock(content: CardContent, ink: string): string {
  if (content.roleTitle !== undefined)
    return text(content.roleTitle, { x: 500, y: 1150, size: 64, fill: ink, weight: 500, maxWidth: 880 })
      + (content.since ? text(`seit ${content.since}`, { x: 500, y: 1245, size: 48, fill: ink, weight: 500 }) : '')
  if (!content.position || !content.attributes) return ''
  return attributeLabels(content.position)
    .map(({ short }, index) => {
      const x = 180 + (index % 3) * 320
      const y = (content.occasionLine ? 1150 : 1175) + Math.floor(index / 3) * 100
      return text(String(content.attributes![index]), { x: x - 8, y, size: 78, fill: ink, weight: 800, anchor: 'end' })
        + text(short, { x: x + 8, y, size: 46, fill: ink, weight: 500, anchor: 'start' })
    })
    .join('')
}
