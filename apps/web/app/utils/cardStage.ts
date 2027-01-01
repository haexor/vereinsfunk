import { cardPng, cardVideo, createCardRenderer, type CardImage, type CardInput, type CardRenderer, type PreparedCard } from '@vereinsfunk/card-renderer'
import type { CardContent, CardType } from '@vereinsfunk/contracts'

// specs/012: eine Zeichenflaeche fuer alle Karten der Seite, Browser erlauben nur wenige. Sie entsteht mit der ersten
// Karte und verschwindet samt der geladenen Fotos mit der letzten.

/** Alles, was eine gezeichnete Karte ausmacht. */
export interface CardLook {
  type: CardType
  content: CardContent
  photoUrl: string | null
  club: { primary: string; accent: string }
  crestUrl: string | null
}

type Tilt = [number, number]

interface View {
  canvas: HTMLCanvasElement
  card: PreparedCard | null
  visible: boolean
  // Zeiger auf der Karte, je -1 bis 1.
  pointer: Tilt | null
  // Neuer Inhalt oder neue Groesse: sofort zeichnen, auch ohne Bewegung.
  isStale: boolean
  onError: (error: unknown) => void
}

/** Karte des naechsten Bildes: die beruehrte, sonst reihum. */
export function nextView<T extends { visible: boolean; pointer: unknown }>(views: readonly T[], turn: number): T | undefined {
  const shown = views.filter((view) => view.visible)
  return shown.find((view) => view.pointer) ?? shown[turn % shown.length]
}

const limit = (value: number) => Math.max(-1, Math.min(1, value))

/** Kippen aus der Lage des Handys; null auf Geraeten ohne Sensor. */
export function deviceTilt({ gamma, beta }: { gamma: number | null; beta: number | null }): Tilt | null {
  return gamma === null || beta === null ? null : [limit(gamma / 30), limit((beta - 45) / 45)]
}

/** Gibt einem SVG eine feste Groesse aus seiner viewBox; ohne sie zeichnen manche Browser nichts. */
export function sizedSvg(svg: string): string {
  return svg.replace(/<svg\b[^>]*>/, (tag) => {
    const [, , width, height] = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? []
    if (!width || !height) return tag
    const scale = 512 / Math.max(width, height)
    return tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g, '').replace('<svg', `<svg width="${Math.round(width * scale)}" height="${Math.round(height * scale)}"`)
  })
}

/** Immer nur ein Lauf; kommen waehrenddessen neue Werte, folgt nur der letzte. Ein Fehler zaehlt nur, wenn nichts Neueres wartet. */
export function latestOnly<T>(run: (value: T) => Promise<void>): (value: T) => Promise<void> {
  let waiting: { value: T } | null = null
  let running: Promise<void> | null = null
  async function runWaiting() {
    while (waiting) {
      const { value }: { value: T } = waiting
      waiting = null
      try {
        await run(value)
      } catch (error) {
        if (!waiting) throw error
      }
    }
  }
  return (value) => {
    waiting = { value }
    running ??= runWaiting().finally(() => { running = null })
    return running
  }
}

/** Ein Fehler beim Zeichnen nimmt nur diese Karte heraus; die uebrigen bewegen sich weiter. */
export function drawOrReport(view: { card: { dispose(): void } | null; onError: (error: unknown) => void }, drawView: () => void): void {
  try {
    drawView()
  } catch (error) {
    view.card?.dispose()
    view.card = null
    view.onError(error)
  }
}

const views: View[] = []
const images = new Map<string, Promise<CardImage>>()
let renderer: CardRenderer | null = null
let turn = 0
let frameRequest = 0
let tiltOfDevice: Tilt | null = null

async function decode(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  // Sonst duerfte die Karte mit dem Foto nicht wieder ausgelesen werden.
  image.crossOrigin = 'anonymous'
  image.src = url
  await image.decode()
  return image
}

async function decodeCrest(url: string): Promise<HTMLImageElement> {
  const file = await (await fetch(url)).blob()
  if (!file.type.includes('svg')) return decode(url)
  const sized = URL.createObjectURL(new Blob([sizedSvg(await file.text())], { type: 'image/svg+xml' }))
  try {
    const crest = await decode(sized)
    // Ohne viewBox und Groesse laesst es sich nicht zeichnen und hielte sonst die ganze Karte auf.
    if (crest.naturalWidth === 0) throw new Error('crest_without_size')
    return crest
  } finally {
    URL.revokeObjectURL(sized)
  }
}

function image(url: string, load: (url: string) => Promise<CardImage>): Promise<CardImage> {
  const known = images.get(url)
  if (known) return known
  const loading = load(url)
  images.set(url, loading)
  loading.catch(() => images.delete(url))
  return loading
}

/** Laedt das Foto schon vor dem Zeichnen: Seine Adresse gilt nur zehn Minuten. */
export function keepPhoto(url: string | null): void {
  if (url) image(url, decode).catch(() => undefined)
}

async function toInput({ type, content, photoUrl, club, crestUrl }: CardLook): Promise<CardInput> {
  const [photo, crest] = await Promise.all([
    photoUrl && content.photo ? image(photoUrl, decode) : null,
    // Ein fehlendes Wappen haelt die Karte nicht auf.
    crestUrl ? image(crestUrl, decodeCrest).catch((error: unknown) => { console.error('Wappen konnte nicht geladen werden', error); return null }) : null,
  ])
  return { type, content, club, crest, photo: photo && content.photo ? { image: photo, cutout: content.photo.useCutout, x: content.photo.x, y: content.photo.y, scale: content.photo.scale } : null }
}

const openRenderer = (): CardRenderer => (renderer ??= createCardRenderer())

function draw(target: CardRenderer, view: View, time: number, tilt: Tilt): void {
  const { width, height } = view.canvas
  const frame = target.frame(view.card!, { time, tilt, width, height })
  const context = view.canvas.getContext('2d')
  if (!frame || !context) return
  context.clearRect(0, 0, width, height)
  context.drawImage(frame, 0, 0)
  view.isStale = false
}

function startDrawing(target: CardRenderer): void {
  if (frameRequest) return
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const tick = (milliseconds: number) => {
    const ready = views.filter((view) => view.card && view.canvas.width > 0)
    const time = milliseconds / 1000
    const stale = ready.find((view) => view.visible && view.isStale)
    const view = stale ?? (reducedMotion.matches ? undefined : nextView(ready, turn++))
    if (view) {
      const isStill = reducedMotion.matches
      const tilt: Tilt = isStill ? [0.25, -0.2] : (view.pointer ?? tiltOfDevice ?? [Math.sin(time * 0.7) * 0.55, Math.cos(time * 0.55) * 0.35])
      drawOrReport(view, () => draw(target, view, view.card!.stillAt + (isStill ? 0 : time), tilt))
      view.canvas.style.transform = isStill ? '' : `rotateY(${tilt[0] * 13}deg) rotateX(${-tilt[1] * 10}deg)`
    }
    frameRequest = requestAnimationFrame(tick)
  }
  frameRequest = requestAnimationFrame(tick)
}

function onDeviceOrientation(event: DeviceOrientationEvent): void {
  tiltOfDevice = deviceTilt(event)
}

function closeStage(): void {
  cancelAnimationFrame(frameRequest)
  frameRequest = 0
  removeEventListener('deviceorientation', onDeviceOrientation)
  tiltOfDevice = null
  images.clear()
  renderer?.dispose()
  renderer = null
}

/** Setzt eine Karte auf die Seite. */
export function addCardView(canvas: HTMLCanvasElement, scale: number, onError: (error: unknown) => void) {
  const view: View = { canvas, card: null, visible: false, pointer: null, isStale: true, onError }
  if (views.length === 0) addEventListener('deviceorientation', onDeviceOrientation)
  views.push(view)
  return {
    view,
    /** Zeigt diesen Stand. Beim Ziehen kommen viele hintereinander. */
    show: latestOnly<CardLook>(async (look) => {
      const input = await toInput(look)
      if (!views.includes(view)) return
      const target = openRenderer()
      const card = await target.prepare(input, scale)
      if (!views.includes(view)) return card.dispose()
      view.card?.dispose()
      view.card = card
      view.isStale = true
      startDrawing(target)
    }),
    remove() {
      views.splice(views.indexOf(view), 1)
      view.card?.dispose()
      if (views.length === 0) closeStage()
    },
  }
}

export async function drawCardPng(look: CardLook): Promise<Blob> {
  const input = await toInput(look)
  return cardPng(openRenderer(), input)
}

export async function drawCardVideo(look: CardLook, onProgress: (share: number) => void): Promise<Blob> {
  const input = await toInput(look)
  return cardVideo(openRenderer(), input, onProgress)
}
