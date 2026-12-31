import type { CardContent } from '@vereinsfunk/contracts'
import type { CardDesign, ClubColors } from './design.js'
import { imageSize, PHOTO_BOTTOM, photoRect, type Placement } from './photoRect.js'
import { cardText, type TextLine } from './textLayout.js'

export const FONT_FAMILY = 'Space Grotesk'
const WIDTH = 1000
const HEIGHT = 1400

export type CardImage = ImageBitmap | HTMLImageElement | HTMLCanvasElement

export interface CardPhoto extends Placement {
  image: CardImage
  // Freigestellt bekommt das Foto eine Lichtkante, sonst weiche Raender.
  cutout: boolean
}

function layer(scale: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(WIDTH * scale)
  canvas.height = Math.round(HEIGHT * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas_unavailable')
  context.scale(scale, scale)
  return [canvas, context]
}

function gradient(context: CanvasRenderingContext2D, line: [number, number, number, number], stops: readonly string[]): CanvasGradient {
  const result = context.createLinearGradient(...line)
  stops.forEach((stop, index) => result.addColorStop(index / (stops.length - 1), stop))
  return result
}

/** Ohne Foto: gesichtslose Figur im Trikot des Vereins. */
function drawPlaceholder(context: CanvasRenderingContext2D, club: ClubColors): void {
  context.fillStyle = gradient(context, [180, 0, 820, 0], ['#0a0a0c', club.primary, club.primary, '#0a0a0c'])
  context.fill(new Path2D('M150 960C165 760 240 715 400 672H600C760 715 835 760 850 960Z'))
  context.fillStyle = club.accent
  context.fill(new Path2D('M388 676Q500 790 612 676L588 664Q500 752 412 664Z'))
  context.fillStyle = gradient(context, [400, 0, 600, 0], ['#23262c', '#6a717c', '#5c636e', '#1d2025'])
  context.fill(new Path2D('M424 590L412 668Q500 752 588 668L576 590Z'))
  context.fillStyle = gradient(context, [350, 0, 650, 0], ['#2b2f36', '#868e9a', '#727a86', '#24272d'])
  context.beginPath()
  context.ellipse(500, 462, 132, 168, 0, 0, 2 * Math.PI)
  context.fill()
}

/** Laesst Seiten und Oberkante eines nicht freigestellten Fotos auslaufen. */
function feather(context: CanvasRenderingContext2D, rect: ReturnType<typeof photoRect>): void {
  context.globalCompositeOperation = 'destination-in'
  const opaque = '#000'
  const clear = '#0000'
  context.fillStyle = gradient(context, [rect.x, 0, rect.x + rect.width, 0], [clear, opaque, opaque, opaque, opaque, opaque, clear])
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = gradient(context, [0, rect.y, 0, rect.y + rect.height], [clear, opaque, opaque, opaque, opaque, opaque, opaque])
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.globalCompositeOperation = 'source-over'
}

/** Endet das Foto oberhalb des Feldes mit den Werten, laeuft es unten aus, statt gerade abzubrechen. */
function fadeBottom(context: CanvasRenderingContext2D, bottom: number): void {
  if (bottom >= PHOTO_BOTTOM) return
  context.globalCompositeOperation = 'destination-in'
  context.fillStyle = gradient(context, [0, bottom - 160, 0, bottom], ['#000', '#0000'])
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.globalCompositeOperation = 'source-over'
}

export function personLayer(photo: CardPhoto | null, club: ClubColors, scale: number): HTMLCanvasElement {
  const [canvas, context] = layer(scale)
  if (!photo) {
    drawPlaceholder(context, club)
    return canvas
  }
  const rect = photoRect(imageSize(photo.image), photo)
  context.imageSmoothingQuality = 'high'
  context.drawImage(photo.image, rect.x, rect.y, rect.width, rect.height)
  if (!photo.cutout) feather(context, rect)
  fadeBottom(context, rect.y + rect.height)
  return canvas
}

function drawCrest(context: CanvasRenderingContext2D, crest: CardImage): void {
  const size = 170
  const real = imageSize(crest)
  const fit = Math.min(size / real.width, size / real.height)
  const [width, height] = [real.width * fit, real.height * fit]
  context.drawImage(crest, 865 - width / 2, 190 - height / 2, width, height)
}

function drawLine(context: CanvasRenderingContext2D, line: TextLine, design: CardDesign): void {
  context.font = font(line.size)
  context.textAlign = line.align
  context.fillStyle = '#ffffff'
  if (line.tone === 'soft') context.fillStyle = '#ffffffc0'
  if (line.tone === 'number') context.fillStyle = gradient(context, [0, 60, 0, 306], ['#ffffff', design.accent, '#ffffff', design.accent])
  if (line.tone === 'ribbon') {
    context.save()
    context.shadowBlur = 0
    context.fillStyle = design.accent
    context.beginPath()
    context.roundRect(200, 893, 600, 74, 37)
    context.fill()
    context.fillStyle = '#0a0c10'
    context.letterSpacing = '3px'
    context.fillText(line.text, line.x, line.y, line.maxWidth)
    context.restore()
    return
  }
  context.fillText(line.text, line.x, line.y, line.maxWidth)
}

const font = (size: number) => `700 ${size}px "${FONT_FAMILY}", sans-serif`

/** Schrift und Wappen; liegt unveraendert ueber dem Effekt. */
export function textLayer(content: CardContent, design: CardDesign, crest: CardImage | null, scale: number): HTMLCanvasElement {
  const [canvas, context] = layer(scale)
  context.shadowColor = '#000d'
  context.shadowBlur = 22 * scale
  const lines = cardText(content, design.label, (text, size) => {
    context.font = font(size)
    return context.measureText(text).width
  })
  for (const line of lines) drawLine(context, line, design)
  if (crest) drawCrest(context, crest)
  return canvas
}
