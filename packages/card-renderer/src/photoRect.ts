export interface Placement {
  x: number
  y: number
  scale: number
}

// Fotoflaeche auf der Karte (1000 x 1400): unten laeuft das Foto in das Feld mit den Werten.
const AREA = { x: 50, y: 20, width: 900, height: 920 }

/** Foto ganz in die Flaeche einpassen, unten buendig, dann um deren Mitte skalieren und verschieben. */
export function photoRect(image: { width: number; height: number }, { x, y, scale }: Placement) {
  const fit = Math.min(AREA.width / image.width, AREA.height / image.height)
  const [width, height] = [image.width * fit, image.height * fit]
  const [centerX, centerY] = [AREA.x + AREA.width / 2, AREA.y + AREA.height / 2]
  return {
    x: centerX - (width / 2) * scale + x,
    y: centerY + (AREA.y + AREA.height - height - centerY) * scale + y,
    width: width * scale,
    height: height * scale,
  }
}
