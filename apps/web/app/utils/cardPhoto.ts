import type { CutoutReply, CutoutRequest } from '../workers/cutout'
import { ApiRequestError } from './apiClient'
import { applyMask, encodeWithin, fitWithin, hasTransparency, modelInput, modelSize } from './cutout'

// specs/012: ein gewaehltes Bild fuer die Karte vorbereiten. Alles hier laeuft auf dem Geraet.

const MAX_SIDE = 2048
// Die API nimmt 8 MiB je Datei an; als PNG aus Safari kann ein Foto groesser werden.
const MAX_BYTES = 7.5 * 1024 * 1024

function drawn(source: CanvasImageSource, { width, height }: { width: number; height: number }): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('canvas_unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return [canvas, context]
}

async function readImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } catch {
    throw new ApiRequestError('invalid_photo')
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function toFile(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  // Wo der Browser kein WebP schreibt, wird es ein PNG.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
  if (!blob) throw new Error('canvas_unavailable')
  return blob
}

function maskOf(request: CutoutRequest, signal: AbortSignal): Promise<Float32Array> {
  signal.throwIfAborted()
  const worker = new Worker(new URL('../workers/cutout.ts', import.meta.url), { type: 'module' })
  return new Promise<Float32Array>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    worker.onerror = (event) => reject(new Error(event.message || 'cutout_worker_failed'))
    worker.onmessage = ({ data }: MessageEvent<CutoutReply>) => ('mask' in data ? resolve(data.mask) : reject(new Error(data.error)))
    worker.postMessage(request, [request.input.buffer])
  // Danach beenden: Das Modell belegt sonst weiter den Speicher des Handys.
  }).finally(() => worker.terminate())
}

/** Person ohne Hintergrund, in derselben Groesse wie das Foto. */
async function cutOut(photo: HTMLCanvasElement, signal: AbortSignal): Promise<HTMLCanvasElement> {
  const size = modelSize(photo)
  const [small, smallContext] = drawn(photo, size)
  const pixels = smallContext.getImageData(0, 0, size.width, size.height)
  applyMask(pixels.data, await maskOf({ input: modelInput(pixels.data), ...size }, signal))
  smallContext.putImageData(pixels, 0, 0)
  const [result, context] = drawn(photo, photo)
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(small, 0, 0, photo.width, photo.height)
  return result
}

export interface PreparedPhoto {
  original: Blob
  // null: Das Geraet konnte nicht freistellen.
  cutout: Blob | null
}

export async function prepareCardPhoto(file: File, signal: AbortSignal): Promise<PreparedPhoto> {
  const image = await readImage(file)
  const size = fitWithin({ width: image.naturalWidth, height: image.naturalHeight }, MAX_SIDE)
  const [photo, context] = drawn(image, size)
  const isCutOut = hasTransparency(context.getImageData(0, 0, size.width, size.height).data)
  const cutout = isCutOut ? photo : await cutOut(photo, signal).catch((error: unknown) => {
    signal.throwIfAborted()
    console.error('Foto konnte nicht freigestellt werden', error)
    return null
  })
  const encode = (canvas: HTMLCanvasElement, type: string, side: number) => {
    const target = fitWithin(canvas, side)
    return toFile(target.width === canvas.width ? canvas : drawn(canvas, target)[0], type)
  }
  // Foto und freigestellte Fassung muessen gleich gross bleiben, deshalb werden sie gemeinsam verkleinert.
  const [original, cutoutFile] = await encodeWithin(async (side) => Promise.all([
    encode(photo, isCutOut ? 'image/webp' : 'image/jpeg', side),
    ...(cutout ? [encode(cutout, 'image/webp', side)] : []),
  ]), MAX_SIDE, MAX_BYTES)
  // Wer inzwischen gegangen ist, will das Foto nicht mehr, schon gar nicht auf der naechsten Karte.
  signal.throwIfAborted()
  return { original: original!, cutout: cutoutFile ?? null }
}
