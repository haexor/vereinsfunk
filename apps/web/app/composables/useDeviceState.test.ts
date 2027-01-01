import { computed, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDeviceState } from './useDeviceState'

const values = new Map<string, string>()

describe('useDeviceState', () => {
  beforeEach(() => {
    values.clear()
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useState', (_key: string, init: () => unknown) => ref(init()))
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('stays a cookie in the browser, so that the server knows it', () => {
    const cookie = ref(null)
    const useCookie = vi.fn(() => cookie)
    vi.stubGlobal('useCookie', useCookie)
    expect(useDeviceState('vf-brand', { maxAge: 5 })).toBe(cookie)
    expect(useCookie).toHaveBeenCalledWith('vf-brand', expect.objectContaining({ maxAge: 5 }))
    expect(values.size).toBe(0)
  })

  it('survives a restart of the app', () => {
    vi.stubGlobal('isTauri', true)
    const state = useDeviceState<{ id: string }>('vf-scope-cookie')
    expect(state.value).toBeNull()
    state.value = { id: 'u13' }
    expect(useDeviceState('vf-scope-cookie').value).toEqual({ id: 'u13' })
    state.value = null
    expect(values.size).toBe(0)
  })

  it('treats broken content as missing', () => {
    vi.stubGlobal('isTauri', true)
    values.set('vf-brand', '{')
    expect(useDeviceState('vf-brand').value).toBeNull()
  })
})
