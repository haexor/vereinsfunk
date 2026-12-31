import { describe, expect, it } from 'vitest'
import { photoRect } from './photoRect.js'

describe('photoRect', () => {
  it('fits a portrait into the photo area, standing on its lower edge', () => {
    expect(photoRect({ width: 1000, height: 2000 }, { x: 0, y: 0, scale: 1 })).toEqual({ x: 270, y: 20, width: 460, height: 920 })
  })

  it('fits a landscape photo by its width', () => {
    expect(photoRect({ width: 1800, height: 900 }, { x: 0, y: 0, scale: 1 })).toEqual({ x: 50, y: 490, width: 900, height: 450 })
  })

  it('scales around the middle of the area and then moves', () => {
    expect(photoRect({ width: 1000, height: 2000 }, { x: 10, y: -20, scale: 2 })).toEqual({ x: 50, y: -440 - 20, width: 920, height: 1840 })
  })
})
