// Probeblatt aller Karten: pnpm --filter @vereinsfunk/card-renderer samples
// ?c=<0-4> waehlt die Vereinsfarben, ?still zeigt Standbilder, ?t=<Sekunden> einen anderen Zeitpunkt, ?long lange Texte.
import type { CardContent, CardType } from '@vereinsfunk/contracts'
import { CARD_ASPECT, cardPng, cardVideo, createCardRenderer, type PreparedCard } from '../src/index.js'

const CLUBS = [['#0f4a30', '#caff4a'], ['#0b3d91', '#58c8ff'], ['#8f1020', '#ffffff'], ['#ffd400', '#0b3d91'], ['#101010', '#151515']] as const
const query = new URLSearchParams(location.search)
const [primary, accent] = CLUBS[Number(query.get('c') ?? 0)] ?? CLUBS[0]
const long = query.has('long')
const still = query.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches

const name = long ? 'Maximiliane Freifrau Zu Hohenbeispiel' : 'Kim Beispiel'
const player = (value: number, occasionLine?: string): CardContent => ({
  name, position: long ? 'TW' : 'ST', attributes: [84, 81, 68, 79, 41, 72], rating: { value, manual: true }, photo: null, frameId: null,
  occasionLine: long && occasionLine ? '3:1 gegen SV Nordstadt am Sonntag' : occasionLine,
})
const role = (roleTitle: string): CardContent => ({ name, roleTitle, since: 2019, photo: null, frameId: null })
const SAMPLES: [CardType, CardContent][] = [
  ['player', player(62)], ['player', player(71)], ['player', player(84)],
  ['top_scorer', player(88, '27 Tore')], ['man_of_match', player(86, '3:1 gegen SV Nordstadt')], ['new_signing', player(79, 'Saison 2026/27')],
  ['jubilee', player(82, '100 Spiele')], ['season_end', player(80, 'Saison 2026/27')], ['coach', role('Cheftrainer')], ['staff', role('Betreuerin')],
]

const font = new FontFace('Space Grotesk', `url(${new URL('../../../apps/web/public/fonts/space-grotesk/space-grotesk.woff2', import.meta.url).href})`, { weight: '600 700' })
document.fonts.add(await font.load())

const crest = new Image()
crest.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 100 100"><path d="M10 8H90V50Q90 82 50 96Q10 82 10 50Z" fill="${primary}" stroke="#fff" stroke-width="6"/><path d="M50 24 57 43H77L61 55 67 75 50 63 33 75 39 55 23 43H43Z" fill="${accent}"/></svg>`)}`
await crest.decode()

const renderer = createCardRenderer()
const width = 496
const height = Math.round(width / CARD_ASPECT)
const views: { card: PreparedCard; canvas: HTMLCanvasElement; pointer: [number, number] | null }[] = []

function show({ card, canvas }: (typeof views)[number], time: number, tilt: [number, number]): void {
  const frame = renderer.frame(card, { time, tilt, width, height })
  const context = canvas.getContext('2d')!
  if (!frame) return
  context.clearRect(0, 0, width, height)
  context.drawImage(frame, 0, 0)
  canvas.style.transform = `rotateY(${tilt[0] * 13}deg) rotateX(${-tilt[1] * 10}deg)`
}

function button(text: string, extension: string, create: (progress: (share: number) => void) => Promise<Blob>): HTMLButtonElement {
  const element = document.createElement('button')
  element.textContent = text
  element.onclick = async () => {
    element.disabled = true
    try {
      const blob = await create((share) => (element.textContent = `${Math.round(share * 100)} %`))
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `karte.${extension}`
      link.click()
      element.textContent = text
    } catch (error) {
      element.textContent = `Fehler: ${error instanceof Error ? error.message : String(error)}`
    }
    element.disabled = false
  }
  return element
}

CLUBS.forEach((colors, index) => {
  const link = document.createElement('a')
  link.href = `?c=${index}`
  link.textContent = colors.join(' ')
  document.querySelector('nav')!.append(link)
})
for (const [type, content] of SAMPLES) {
  const card = await renderer.prepare({ type, content, club: { primary, accent }, crest, photo: null })
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const view: (typeof views)[number] = { card, canvas, pointer: null }
  canvas.onpointermove = ({ offsetX, offsetY }) => (view.pointer = [(offsetX / canvas.clientWidth) * 2 - 1, (offsetY / canvas.clientHeight) * 2 - 1])
  canvas.onpointerleave = () => (view.pointer = null)
  const figure = document.createElement('figure')
  figure.append(canvas, button('PNG', 'png', () => cardPng(renderer, card)), ' ', button('Video', 'mp4', (progress) => cardVideo(renderer, card, progress)))
  document.querySelector('main')!.append(figure)
  views.push(view)
  show(view, Number(query.get('t') ?? card.stillAt), [0.25, -0.2])
}
document.documentElement.dataset.ready = 'true'

if (!still) {
  let turn = 0
  const tick = (milliseconds: number) => {
    const time = milliseconds / 1000
    // Fluessig laeuft nur die beruehrte Karte, sonst reihum.
    const active = views.find((view) => view.pointer) ?? views[turn++ % views.length]!
    show(active, time + active.card.stillAt, active.pointer ?? [Math.sin(time * 0.7) * 0.55, Math.cos(time * 0.55) * 0.35])
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
