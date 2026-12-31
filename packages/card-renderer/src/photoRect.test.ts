import { describe, expect, it } from 'vitest'
import { imageSize, photoRect } from './photoRect.js'

describe('photoRect', () => {
  it('fits a portrait into the photo area, standing on its lower edge', () => {
    expect(photoRect({ width: 1000, height: 2000 }, { x: 0, y: 0, scale: 1 })).toEqual({ x: 270, y: 20, width: 460, height: 920 })
  })

  it('fits a landscape photo by its width', () => {
    expect(photoRect({ width: 1800, height: 900 }, { x: 0, y: 0, scale: 1 })).toEqual({ x: 50, y: 490, width: 900, height: 450 })
  })

  it('scales from the lower edge, so a small photo still reaches the panel, and then moves', () => {
    expect(photoRect({ width: 1000, height: 2000 }, { x: 0, y: 0, scale: 0.5 })).toEqual({ x: 385, y: 480, width: 230, height: 460 })
    expect(photoRect({ width: 1000, height: 2000 }, { x: 10, y: -20, scale: 2 })).toEqual({ x: 50, y: -920, width: 920, height: 1840 })
  })
})

describe('imageSize', () => {
  it('uses the real size of an image element, not the size it is shown at', () => {
    expect(imageSize({ width: 200, height: 200, naturalWidth: 3000, naturalHeight: 4000 })).toEqual({ width: 3000, height: 4000 })
    expect(imageSize({ width: 800, height: 1000 })).toEqual({ width: 800, height: 1000 })
  })

  it('refuses an image without a size, which the browser would silently leave out', () => {
    expect(() => imageSize({ width: 200, height: 200, naturalWidth: 0, naturalHeight: 0 })).toThrow('card_image_without_size')
  })
})
