import { describe, expect, it } from 'vitest'
import { applyMask, encodeWithin, fitWithin, hasTransparency, modelInput, modelSize } from './cutout'

describe('Freistellen', () => {
  it('verkleinert nur Fotos, die groesser als erlaubt sind', () => {
    expect(fitWithin({ width: 4000, height: 3000 }, 2048)).toEqual({ width: 2048, height: 1536 })
    expect(fitWithin({ width: 800, height: 1200 }, 2048)).toEqual({ width: 800, height: 1200 })
    expect(fitWithin({ width: 9000, height: 2 }, 2048)).toEqual({ width: 2048, height: 1 })
  })

  it('gibt dem Modell etwa 512 Punkte an der kurzen Seite, immer ein Vielfaches von 32', () => {
    expect(modelSize({ width: 1536, height: 2048 })).toEqual({ width: 512, height: 672 })
    expect(modelSize({ width: 300, height: 300 })).toEqual({ width: 512, height: 512 })
  })

  it('begrenzt die lange Seite, damit ein Panorama den Speicher nicht sprengt', () => {
    expect(modelSize({ width: 2048, height: 100 })).toEqual({ width: 1024, height: 64 })
  })

  it('ordnet die Farben nach Kanaelen und legt sie zwischen -1 und 1', () => {
    expect([...modelInput(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]))]).toEqual([1, -1, -1, 1, -1, -1])
  })

  it('macht aus der Maske die Deckkraft und laesst die Farben stehen', () => {
    const pixels = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255])
    applyMask(pixels, new Float32Array([1, 0.5]))
    expect([...pixels]).toEqual([10, 20, 30, 255, 40, 50, 60, 128])
  })

  it('verkleinert weiter, bis beide Dateien klein genug sind, und haelt sie gleich gross', async () => {
    const encode = async (side: number) => [new Blob(['x'.repeat(side / 2)]), new Blob(['x'.repeat(side)])]
    expect((await encodeWithin(encode, 2048, 1500)).map((blob) => blob.size)).toEqual([717, 1434])
    expect((await encodeWithin(encode, 1000, 1500)).map((blob) => blob.size)).toEqual([500, 1000])
  })

  it('erkennt ein Bild, das schon freigestellt ist, aber nicht an einzelnen weichen Punkten', () => {
    const pixels = new Uint8ClampedArray(400).fill(255)
    expect(hasTransparency(pixels)).toBe(false)
    pixels[3] = 0
    expect(hasTransparency(pixels)).toBe(false)
    for (let index = 3; index < 100; index += 4) pixels[index] = 0
    expect(hasTransparency(pixels)).toBe(true)
  })
})
