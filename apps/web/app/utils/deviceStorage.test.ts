import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ loadDeviceValues: vi.fn(), setDeviceValue: vi.fn(), removeDeviceValue: vi.fn(), clearDeviceValues: vi.fn() }))
vi.mock('./nativeApp', () => native)

describe('deviceStorage', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    const localValues = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => localValues.get(key) ?? null,
      setItem: (key: string, value: string) => { localValues.set(key, value) },
      removeItem: (key: string) => { localValues.delete(key) },
    })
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

  it('keeps a failed device cleanup pending and retries it before loading values', async () => {
    const calls: string[] = []
    native.clearDeviceValues.mockImplementationOnce(async () => { calls.push('clear'); throw new Error('offline') })
    native.clearDeviceValues.mockImplementationOnce(async () => { calls.push('clear') })
    native.loadDeviceValues.mockImplementation(async () => { calls.push('load'); return {} })
    const { clearDeviceStorage, openDeviceStorage } = await import('./deviceStorage')

    await expect(clearDeviceStorage()).rejects.toThrow('offline')
    await openDeviceStorage()

    expect(calls).toEqual(['clear', 'clear', 'load'])
    expect(localStorage.getItem('vf-device-clear-pending')).toBeNull()
  })

  it('reports an unknown device store as potentially containing an unsaved draft', async () => {
    native.loadDeviceValues.mockRejectedValue('storage_failed')
    const { deviceStorageLoadFailed, openDeviceStorage } = await import('./deviceStorage')

    await openDeviceStorage()

    expect(deviceStorageLoadFailed()).toBe(true)
  })
})
