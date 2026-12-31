import { afterEach, describe, expect, it, vi } from 'vitest'
import { webUrl } from './webUrl'

function setup(webBaseUrl: string) {
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { webBaseUrl } }))
  vi.stubGlobal('window', { location: { origin: 'http://tauri.localhost' } })
}

describe('webUrl', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uses the configured address of the browser version', () => {
    setup('https://verein.example')
    expect(webUrl('/auth/callback').toString()).toBe('https://verein.example/auth/callback')
  })

  it('falls back to its own origin', () => {
    setup('')
    expect(webUrl('/auth/callback').toString()).toBe('http://tauri.localhost/auth/callback')
  })
})
