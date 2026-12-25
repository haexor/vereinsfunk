import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@vereinsfunk/domain'
import { brandVariables, deriveSidebarPalette, parseBrandColors, primaryReadability } from './sidebarBrand'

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
      '--brand-strong': '#14221d',
    })
  })

  it.each([
    ['dark green', '#163a2c', '#163a2c'],
    ['red', '#b3261e', '#b3261e'],
    ['a bright club red', '#e2001a', '#e2001a'],
    ['light blue', '#70ade0', '#14221d'],
    ['almost white', '#fdfdf5', '#14221d'],
    ['a middle grey that only passes on pure white', '#767676', '#14221d'],
    ['a middle grey where neither white nor ink is enough', '#7d7d7d', '#14221d'],
  ])('keeps text readable on every brand surface for %s', (_label, primaryColor, strong) => {
    const variables = brandVariables({ primaryColor, accentColor: primaryColor })

    expect(variables['--brand-strong']).toBe(strong)
    expect(contrastRatio('#ffffff', variables['--brand-strong']!)).toBeGreaterThanOrEqual(4.5)
    // Als Schrift auf einer Karte.
    expect(contrastRatio('#fcfcf8', variables['--brand-strong']!)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(variables['--on-brand']!, variables['--brand']!)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(variables['--on-brand-accent']!, variables['--brand-accent']!)).toBeGreaterThanOrEqual(4.5)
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

describe('primaryReadability', () => {
  it('accepts a color that carries white text', () => {
    expect(primaryReadability('#7a1220')).toMatchObject({ isReadable: true, suggestion: null })
  })

  it.each(['#ef2139', '#70ade0', '#ffff00', '#ffffff'])('suggests a darker shade of %s that buttons can use', (color) => {
    const { isReadable, suggestion } = primaryReadability(color)
    expect(isReadable).toBe(false)
    expect(primaryReadability(suggestion!).isReadable).toBe(true)
    expect(brandVariables({ primaryColor: suggestion!, accentColor: '#2b2b2b' })['--brand-strong']).toBe(suggestion)
  })

  it('stays as close to the club color as possible', () => {
    expect(primaryReadability('#ef2139').suggestion).toMatch(/^#e[0-9a-f]1[ef]3[5-8]$/)
  })
})
