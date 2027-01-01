// specs/012: Rechenschritte des Freistellens, ohne Browser pruefbar. Das Modell selbst laeuft in workers/cutout.ts.

interface Size {
  width: number
  height: number
}

/** Groesse, die in `max` passt; kleinere Bilder bleiben, wie sie sind. */
export function fitWithin({ width, height }: Size, max: number): Size {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** MODNet ist auf 512 Punkte an der kurzen Seite trainiert und verlangt Vielfache von 32. */
export function modelSize({ width, height }: Size): Size {
  const scale = Math.min(512 / Math.min(width, height), 1024 / Math.max(width, height))
  const step = (side: number) => Math.max(32, Math.round((side * scale) / 32) * 32)
  return { width: step(width), height: step(height) }
}

/** RGBA-Punkte als Eingabe des Modells: erst alle roten, dann alle gruenen, dann alle blauen Werte. */
export function modelInput(pixels: Uint8ClampedArray): Float32Array<ArrayBuffer> {
  const count = pixels.length / 4
  const input = new Float32Array(count * 3)
  for (let index = 0; index < count; index++)
    for (let channel = 0; channel < 3; channel++) input[channel * count + index] = pixels[index * 4 + channel]! / 127.5 - 1
  return input
}

/** Setzt die Deckkraft aus der Maske (0 = Hintergrund, 1 = Person). */
export function applyMask(pixels: Uint8ClampedArray, mask: Float32Array): void {
  mask.forEach((share, index) => (pixels[index * 4 + 3] = share * 255))
}

/** Ist das Bild schon freigestellt? Ab zwei Prozent durchsichtiger Flaeche. */
export function hasTransparency(pixels: Uint8ClampedArray): boolean {
  let clear = 0
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index]! < 128) clear++
  return clear / (pixels.length / 4) > 0.02
}

/** Verkleinert so lange, bis jede Datei hoechstens `limit` Bytes hat. `encode` liefert alle Dateien zu einer langen Seite. */
export async function encodeWithin<T extends readonly Blob[]>(encode: (side: number) => Promise<T>, side: number, limit: number): Promise<T> {
  const files = await encode(side)
  return files.every((file) => file.size <= limit) ? files : encodeWithin(encode, Math.round(side * 0.7), limit)
}
