import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ loadDeviceValues: vi.fn(), setDeviceValue: vi.fn(), removeDeviceValue: vi.fn(), clearDeviceValues: vi.fn() }))
vi.mock('./nativeApp', () => native)

describe('deviceStorage', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('is localStorage in the browser', async () => {
    const localStorage = { getItem: () => 'browser' }
    vi.stubGlobal('localStorage', localStorage)
    const { deviceStorage } = await import('./deviceStorage')
    expect(deviceStorage()).toBe(localStorage)
    vi.unstubAllGlobals()
  })

  it('reads what the app kept and writes every change through, in order', async () => {
    native.loadDeviceValues.mockResolvedValue({ a: '1' })
    const order: string[] = []
    native.setDeviceValue.mockImplementation(async (_key, value) => {
      if (value === 'slow') await new Promise((resolve) => setTimeout(resolve, 10))
      order.push(value)
    })
    const { clearDeviceStorage, deviceStorage, openDeviceStorage } = await import('./deviceStorage')
    await openDeviceStorage()
    const storage = deviceStorage()
    expect(storage.getItem('a')).toBe('1')
    storage.setItem('b', 'slow')
    storage.setItem('b', 'fast')
    storage.removeItem('a')
    storage.removeItem('unknown')
    expect([storage.length, storage.key(0), storage.key(1), storage.getItem('b')]).toEqual([1, 'b', null, 'fast'])
    await clearDeviceStorage()
    expect(order).toEqual(['slow', 'fast'])
    expect(native.removeDeviceValue.mock.calls).toEqual([['a']])
    expect(native.clearDeviceValues).toHaveBeenCalledOnce()
    expect(storage.length).toBe(0)
  })

  it('works without the file and never logs a value', async () => {
    native.loadDeviceValues.mockRejectedValue('storage_failed')
    native.setDeviceValue.mockRejectedValue('storage_failed')
    const { clearDeviceStorage, deviceStorage, openDeviceStorage } = await import('./deviceStorage')
    await openDeviceStorage()
    deviceStorage().setItem('entwurf', 'privat')
    expect(deviceStorage().getItem('entwurf')).toBe('privat')
    await clearDeviceStorage()
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('privat')
  })
})
