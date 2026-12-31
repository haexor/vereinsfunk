export interface Placement {
  x: number
  y: number
  scale: number
}

// Fotoflaeche auf der Karte (1000 x 1400): unten laeuft das Foto in das Feld mit den Werten.
const AREA = { x: 50, y: 20, width: 900, height: 920 }

export const PHOTO_BOTTOM = AREA.y + AREA.height

/** Foto ganz in die Flaeche einpassen, unten buendig, dann von der Unterkante aus skalieren und verschieben. */
export function photoRect(image: { width: number; height: number }, { x, y, scale }: Placement) {
  const fit = Math.min(AREA.width / image.width, AREA.height / image.height)
  const [width, height] = [image.width * fit * scale, image.height * fit * scale]
  return {
    x: AREA.x + (AREA.width - width) / 2 + x,
    y: PHOTO_BOTTOM - height + y,
    width,
    height,
  }
}
