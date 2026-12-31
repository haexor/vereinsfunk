import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveSafeRedirect } from './safeRedirect'

describe('resolveSafeRedirect', () => {
  beforeEach(() => vi.stubGlobal('window', { location: { origin: 'https://verein.example' } }))
  afterEach(() => vi.unstubAllGlobals())

  it('keeps a path of its own', () => {
    expect(resolveSafeRedirect('/einladung?token=abc#x')).toBe('/einladung?token=abc#x')
  })

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example/x', '/./\\evil.example', '/a/..//evil.example', 'javascript:alert(1)', ['/a'], undefined])('refuses %j', (candidate) => {
    expect(resolveSafeRedirect(candidate)).toBe('/')
  })
})
