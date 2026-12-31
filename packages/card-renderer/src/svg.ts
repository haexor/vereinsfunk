import { contrastRatio } from '@vereinsfunk/domain'

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ENTITIES[character]!)
}

/** Nur eingebettete Bilder: ein externer Verweis fehlte im PNG und lueden fremde Adressen. */
export function embedded(href: string): string {
  if (!/^data:(image\/(png|jpeg|webp|svg\+xml)|font\/woff2);base64,[A-Za-z0-9+/=]*$/.test(href))
    throw new Error('card images and fonts must be base64 data URLs')
  return href
}

export function color(value: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) throw new Error(`invalid hex color: ${value}`)
  return value
}

export function readableOn(background: string): string {
  return contrastRatio('#ffffff', background) >= contrastRatio('#101418', background) ? '#ffffff' : '#101418'
}

interface TextOptions {
  x: number
  y: number
  size: number
  fill: string
  weight?: number
  anchor?: 'start' | 'middle' | 'end'
  maxWidth?: number
  spacing?: number
}

// Ohne DOM laesst sich Text nicht messen; 0,58 em je Zeichen liegt fuer die Kartenschrift knapp ueber
// dem Mittel, zu lange Zeilen werden also eher etwas frueher umbrochen oder gestaucht.
export const fits = (content: string, size: number, width: number, spacing = 0) => content.length * (size * 0.58 + spacing) <= width

export function text(content: string, { x, y, size, fill, weight = 700, anchor = 'middle', maxWidth, spacing }: TextOptions): string {
  const squeeze = maxWidth !== undefined && !fits(content, size, maxWidth, spacing)
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"`
    + `${spacing ? ` letter-spacing="${spacing}"` : ''}${squeeze ? ` textLength="${maxWidth}" lengthAdjust="spacingAndGlyphs"` : ''}>${escapeXml(content)}</text>`
}
