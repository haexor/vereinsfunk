export interface Placement {
  x: number
  y: number
  scale: number
}

interface Size {
  width: number
  height: number
}

/** Echte Bildgroesse; `width` eines Bildelements ist nur die Groesse, in der es auf der Seite steht. */
export function imageSize(image: Size & { naturalWidth?: number; naturalHeight?: number }): Size {
  const size = { width: image.naturalWidth ?? image.width, height: image.naturalHeight ?? image.height }
  // Etwa ein SVG nur mit viewBox: Der Browser wuerde es ohne Fehler weglassen.
  if (size.width === 0 || size.height === 0) throw new Error('card_image_without_size')
  return size
}

// Fotoflaeche auf der Karte (1000 x 1400): unten laeuft das Foto in das Feld mit den Werten.
const AREA = { x: 50, y: 20, width: 900, height: 920 }

export const PHOTO_BOTTOM = AREA.y + AREA.height

/** Foto ganz in die Flaeche einpassen, unten buendig, dann von der Unterkante aus skalieren und verschieben. */
export function photoRect(image: Size, { x, y, scale }: Placement) {
  const fit = Math.min(AREA.width / image.width, AREA.height / image.height)
  const [width, height] = [image.width * fit * scale, image.height * fit * scale]
  return {
    x: AREA.x + (AREA.width - width) / 2 + x,
    y: PHOTO_BOTTOM - height + y,
    width,
    height,
  }
}
