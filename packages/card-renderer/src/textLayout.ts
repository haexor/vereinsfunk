import type { CardContent } from '@vereinsfunk/contracts'
import { attributeLabels } from './rating.js'

export interface TextLine {
  text: string
  x: number
  // Grundlinie der Schrift.
  y: number
  size: number
  align: 'left' | 'center' | 'right'
  tone: 'number' | 'strong' | 'soft' | 'ribbon'
  // Breiter wird die Zeile nie; was nicht passt, wird gestaucht.
  maxWidth?: number
}

/** Breite eines Textes in der Kartenschrift. */
export type Measure = (text: string, size: number) => number

const WIDTH = 880

function largestFit(text: string, sizes: readonly number[], width: number, measure: Measure): number {
  return sizes.find((size) => measure(text, size) <= width) ?? sizes.at(-1)!
}

/** Der Name in einer Zeile; passt er nicht, in zweien, moeglichst gleich lang geteilt. */
function nameLines(name: string, measure: Measure): TextLine[] {
  const base = { x: 500, align: 'center', tone: 'strong', maxWidth: WIDTH } as const
  const words = name.split(/\s+/)
  if (words.length === 1 || measure(name, 82) <= WIDTH) return [{ ...base, text: name, y: 1050, size: 82 }]
  const splits = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')] as const)
  const longer = (split: readonly [string, string]) => Math.max(split[0].length, split[1].length)
  const [first, second] = splits.reduce((best, split) => (longer(split) < longer(best) ? split : best))
  return [{ ...base, text: first, y: 1020, size: 58 }, { ...base, text: second, y: 1082, size: 58 }]
}

function valueLines(content: CardContent): TextLine[] {
  if (!content.position || !content.attributes) return []
  return attributeLabels(content.position).flatMap(({ short }, index): TextLine[] => {
    const x = 190 + (index % 3) * 310
    const y = (content.occasionLine ? 1155 : 1180) + Math.floor(index / 3) * 98
    return [
      { text: String(content.attributes![index]), x, y, size: 76, align: 'right', tone: 'strong' },
      { text: short, x: x + 16, y, size: 44, align: 'left', tone: 'soft' },
    ]
  })
}

/** Alle Texte einer Karte mit Platz und Groesse auf der Flaeche 1000 x 1400. */
export function cardText(content: CardContent, label: string | null, measure: Measure): TextLine[] {
  const lines: TextLine[] = []
  if (content.rating && content.position)
    lines.push(
      { text: String(content.rating.value), x: 175, y: 228, size: 190, align: 'center', tone: 'number' },
      { text: content.position, x: 175, y: 306, size: 68, align: 'center', tone: 'number' },
    )
  lines.push(...nameLines(content.name, measure), ...valueLines(content))
  if (content.roleTitle)
    lines.push({ text: content.roleTitle, x: 500, y: 1180, size: largestFit(content.roleTitle, [62, 52, 44], WIDTH, measure), align: 'center', tone: 'strong', maxWidth: WIDTH })
  if (content.roleTitle && content.since) lines.push({ text: `seit ${content.since}`, x: 500, y: 1262, size: 46, align: 'center', tone: 'soft' })
  if (content.occasionLine)
    // Unten links fehlt die Ecke, deshalb schmaler und etwas nach rechts.
    lines.push({ text: content.occasionLine, x: 520, y: 1332, size: largestFit(content.occasionLine, [48, 42, 36], 760, measure), align: 'center', tone: 'strong', maxWidth: 760 })
  if (label) lines.push({ text: label, x: 500, y: 944, size: 40, align: 'center', tone: 'ribbon', maxWidth: 550 })
  return lines
}
