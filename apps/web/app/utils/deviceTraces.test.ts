import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetDeviceTraces } from './deviceTraces'

function stubStorage(keys: string[]) {
  const stored = new Set(keys)
  vi.stubGlobal('localStorage', {
    get length() { return stored.size },
    key: (index: number) => [...stored][index] ?? null,
    removeItem: (key: string) => { stored.delete(key) },
  })
  return stored
}

describe('forgetDeviceTraces', () => {
  afterEach(() => vi.unstubAllGlobals())
  const keys = ['sb-127-auth-token', 'vf:text-draft:a:b:org', 'vereinsfunk.veo.match-columns', 'fremd']

  it('removes everything personal, but nothing of other apps', () => {
    const stored = stubStorage(keys)
    forgetDeviceTraces()
    expect([...stored]).toEqual(['fremd'])
  })

  it('removes a requested sign-in mail', () => {
    stubStorage([])
    const removeItem = vi.fn()
    vi.stubGlobal('sessionStorage', { removeItem })
    forgetDeviceTraces()
    expect(removeItem).toHaveBeenCalledWith('vf:pending-code')
  })

  it('can keep the session for another try', () => {
    const stored = stubStorage(keys)
    forgetDeviceTraces({ keepSession: true })
    expect([...stored]).toEqual(['sb-127-auth-token', 'fremd'])
  })

  it('does not stop the sign-out when the storage is blocked', () => {
    vi.stubGlobal('localStorage', { get length() { throw new Error('blocked') } })
    expect(() => forgetDeviceTraces()).not.toThrow()
  })
})
