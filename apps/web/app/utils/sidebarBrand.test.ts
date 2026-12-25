import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@vereinsfunk/domain'
import { brandVariables, deriveSidebarPalette, parseBrandColors } from './sidebarBrand'

describe('deriveSidebarPalette', () => {
  it('uses light text on a dark primary color and dark text on a light accent color', () => {
    const palette = deriveSidebarPalette('#163a2c', '#caff4a')

    expect(palette.surface).toBe('#163a2c')
    expect(palette.onSurface).toBe('#ffffff')
    expect(palette.onAction).toBe('#14221d')
  })

  it('keeps a light club color and chooses a dark sidebar foreground', () => {
    const palette = deriveSidebarPalette('#70ade0', '#80bf06')

    expect(palette.surface).toBe('#70ade0')
    expect(palette.onSurface).toBe('#14221d')
    expect(palette.actionSurface).toBe('#80bf06')
    expect(contrastRatio(palette.onAction, palette.actionSurface)).toBeGreaterThanOrEqual(4.5)
  })

  it('does not replace a similar accent color with a product default', () => {
    const palette = deriveSidebarPalette('#163a2c', '#193c2e')

    expect(palette.actionSurface).toBe('#193c2e')
    expect(palette.onAction).toBe('#ffffff')
  })
})

describe('brandVariables', () => {
  it('writes both brand surfaces with their readable text colors as CSS variables', () => {
    expect(brandVariables({ primaryColor: '#70ade0', accentColor: '#163a2c' })).toEqual({
      '--brand': '#70ade0',
      '--on-brand': '#14221d',
      '--brand-accent': '#163a2c',
      '--on-brand-accent': '#ffffff',
    })
  })
})

describe('parseBrandColors', () => {
  it('accepts two hex colors', () => {
    expect(parseBrandColors({ primaryColor: '#70ade0', accentColor: '#163a2c' }))
      .toEqual({ primaryColor: '#70ade0', accentColor: '#163a2c' })
  })

  it.each([
    ['nothing', null],
    ['a missing color', { primaryColor: '#70ade0' }],
    ['a color name', { primaryColor: 'red', accentColor: '#163a2c' }],
    ['injected CSS', { primaryColor: '#70ade0;background:url(//evil.example)', accentColor: '#163a2c' }],
    ['additional fields', { primaryColor: '#70ade0', accentColor: '#163a2c', logo: 'x' }],
  ])('rejects %s', (_label, value) => {
    expect(parseBrandColors(value)).toBeNull()
  })
})
