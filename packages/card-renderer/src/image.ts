import type { CardInput, CardRenderer } from './renderer.js'

// Karte in 1200 x 1680, dazu ringsum der Lichtschein.
const WIDTH = 1488
const HEIGHT = 1968
const SCALE = 1.2

/** Standbild mit durchsichtigem Hintergrund, 10 cm breit in Druckqualitaet. */
export async function cardPng(renderer: CardRenderer, input: CardInput): Promise<Blob> {
  const card = await renderer.prepare(input, SCALE)
  try {
    const canvas = renderer.frame(card, { time: card.stillAt, tilt: [0.25, -0.2], width: WIDTH, height: HEIGHT })
    if (!canvas) throw new Error('webgl_context_lost')
    // toBlob liest die Flaeche noch in diesem Aufruf aus, spaetere Bilder stoeren nicht.
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('card_png_failed')
    return blob
  } finally {
    card.dispose()
  }
}
