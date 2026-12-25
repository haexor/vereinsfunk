import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearLogoCache, loadLogo } from './logoCache'

const PATH = 'organizations/1/brand/organization/logo_primary-abc.png'

describe('loadLogo', () => {
  const stored = new Map<string, Response>()
  const file = new Blob(['logo'], { type: 'image/png' })

  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async (key: string) => stored.get(key)?.clone(),
        put: async (key: string, response: Response) => { stored.set(key, response) },
      }),
      delete: async () => { stored.clear() },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('downloads a logo once and serves it from the browser cache afterwards', async () => {
    const download = vi.fn(async () => file)

    await loadLogo(PATH, download)
    const second = await loadLogo(PATH, download)

    expect(download).toHaveBeenCalledTimes(1)
    expect(await second.text()).toBe('logo')
    expect(second.type).toBe('image/png')
  })

  it('downloads again after the cache was cleared', async () => {
    const download = vi.fn(async () => file)

    await loadLogo(PATH, download)
    await clearLogoCache()
    await loadLogo(PATH, download)

    expect(download).toHaveBeenCalledTimes(2)
  })

  it('still loads the logo when the browser offers no cache or refuses it', async () => {
    vi.stubGlobal('caches', undefined)
    expect(await loadLogo(PATH, async () => file)).toBe(file)
    await expect(clearLogoCache()).resolves.toBeUndefined()

    vi.stubGlobal('caches', { open: async () => { throw new Error('quota') } })
    expect(await loadLogo(PATH, async () => file)).toBe(file)
  })
})
