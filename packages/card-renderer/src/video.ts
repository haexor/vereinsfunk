import { CARD_ASPECT } from './shader.js'
import type { CardInput, CardRenderer } from './renderer.js'

const WIDTH = 1080
const HEIGHT = 1440
const FPS = 30
const FRAMES = FPS * 5
// So viele Bilder am Ende gehen in den Anfang ueber, damit die Schleife nicht springt.
const FADE = 18

function opaqueCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('canvas_unavailable')
  return [canvas, context]
}

/** Kann dieser Browser das Video schreiben? */
export async function canRecordCard(): Promise<boolean> {
  const { canEncodeVideo, QUALITY_VERY_HIGH } = await import('mediabunny')
  return canEncodeVideo('avc', { width: WIDTH, height: HEIGHT, quality: QUALITY_VERY_HIGH })
}

/** MP4 in Endlosschleife. Entsteht Bild fuer Bild und laeuft deshalb auch von langsamen Geraeten fluessig. */
export async function cardVideo(renderer: CardRenderer, input: CardInput, onProgress?: (share: number) => void): Promise<Blob> {
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_VERY_HIGH } = await import('mediabunny')
  const [canvas, context] = opaqueCanvas()
  const [nextStart, nextContext] = opaqueCanvas()

  const height = HEIGHT - 20
  const width = Math.round(height * CARD_ASPECT)
  const backdrop = context.createRadialGradient(WIDTH / 2, HEIGHT * 0.4, 0, WIDTH / 2, HEIGHT * 0.4, HEIGHT * 0.7)
  backdrop.addColorStop(0, '#1b2028')
  backdrop.addColorStop(1, '#07080a')
  const draw = (target: CanvasRenderingContext2D, index: number) => {
    target.fillStyle = backdrop
    target.fillRect(0, 0, WIDTH, HEIGHT)
    const turn = (index / FRAMES) * 2 * Math.PI
    const frame = renderer.frame(card, { time: card.stillAt + index / FPS, tilt: [Math.sin(turn) * 0.6, Math.cos(turn) * 0.35 - 0.35], width, height })
    if (!frame) throw new Error('webgl_context_lost')
    target.drawImage(frame, (WIDTH - width) / 2, 10)
  }

  const card = await renderer.prepare(input)
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_VERY_HIGH })
  output.addVideoTrack(source, { frameRate: FPS })
  try {
    await output.start()
    for (let index = 0; index < FRAMES; index++) {
      draw(context, index)
      const fading = index - (FRAMES - FADE) + 1
      if (fading > 0) {
        // Erst fertig zusammensetzen, dann ueberblenden: Sonst addieren sich die Lichtscheine beider Bilder.
        draw(nextContext, index - FRAMES)
        context.globalAlpha = fading / FADE
        context.drawImage(nextStart, 0, 0)
        context.globalAlpha = 1
      }
      await source.add(index / FPS, 1 / FPS)
      onProgress?.((index + 1) / FRAMES)
    }
    await output.finalize()
  } catch (error) {
    await output.cancel()
    throw error
  } finally {
    card.dispose()
  }
  return new Blob([target.buffer!], { type: 'video/mp4' })
}
