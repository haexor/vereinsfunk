import { AuthSessionMissingError } from '@supabase/supabase-js'
import { ref, type Ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { signOut, useSession } from './useSession'

describe('useSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('treats a missing or terminated auth session as logged out instead of failing', async () => {
    const states = new Map<string, Ref<unknown>>()
    vi.stubGlobal('useState', <T>(key: string, init: () => T) => {
      if (!states.has(key)) states.set(key, ref(init()))
      return states.get(key) as Ref<T>
    })
    vi.stubGlobal('useSupabaseClient', () => ({
      auth: { getUser: async () => ({ data: { user: null }, error: new AuthSessionMissingError() }) },
    }))

    const session = await useSession()

    expect(session.value).toBeNull()
  })

  it('still fails loudly on other auth errors', async () => {
    const states = new Map<string, Ref<unknown>>()
    vi.stubGlobal('useState', <T>(key: string, init: () => T) => {
      if (!states.has(key)) states.set(key, ref(init()))
      return states.get(key) as Ref<T>
    })
    vi.stubGlobal('useSupabaseClient', () => ({
      auth: { getUser: async () => ({ data: { user: null }, error: new Error('network down') }) },
    }))

    await expect(useSession()).rejects.toThrow('network down')
  })

  describe('sign-out', () => {
    function fakeStorage(entries: Record<string, string>) {
      const values = new Map(Object.entries(entries))
      return {
        values,
        get length() { return values.size },
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value) },
        key: (index: number) => [...values.keys()][index] ?? null,
        removeItem: (key: string) => { values.delete(key) },
      }
    }

    function setup(signOutOfService: () => Promise<unknown>) {
      const steps: string[] = []
      const storage = fakeStorage({
        'sb-127-auth-token': 'token',
        'sb-127-auth-token-code-verifier': 'verifier',
        'vf:text-draft:person:verein:org': 'Entwurf',
        'vereinsfunk.veo.match-columns': '[]',
        'andere-app': 'bleibt',
      })
      vi.stubGlobal('localStorage', storage)
      vi.stubGlobal('useState', <T>(_key: string, init: () => T) => ref(init()))
      vi.stubGlobal('useSupabaseClient', () => ({ auth: { signOut: async () => { steps.push('signOut'); return signOutOfService() } } }))
      vi.stubGlobal('forgetBrands', async () => { steps.push('forgetBrands') })
      vi.stubGlobal('navigateTo', async (path: string) => { steps.push(path) })
      return { steps, storage }
    }

    it.each([
      ['with a reachable service', async () => ({ error: null })],
      ['when the service answers with an error', async () => ({ error: new Error('offline') })],
      ['when the service cannot be reached', async () => { throw new Error('offline') }],
    ])('leaves nothing personal on the device %s', async (_name, service) => {
      const { steps, storage } = setup(service)

      await signOut()

      expect(steps).toEqual(['signOut', 'forgetBrands', '/anmelden'])
      expect([...storage.values.keys()]).toEqual(['andere-app', 'vf:signed-out-at'])
    })

    it('also clears the file and the keystore of the app, even without a network', async () => {
      setup(async () => { throw new Error('offline') })
      vi.stubGlobal('isTauri', true)
      vi.stubGlobal('sessionStorage', { clear: vi.fn(), removeItem: vi.fn() })
      const invoke = vi.fn<(command: string) => Promise<void>>(async () => undefined)
      vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke } })

      await signOut()

      expect(invoke.mock.calls.map(([command]) => command)).toEqual(['session_token_clear', 'device_values_clear'])
    })

    it('finishes sign-out when file cleanup fails and leaves cleanup pending', async () => {
      const { steps } = setup(async () => ({ error: null }))
      vi.stubGlobal('isTauri', true)
      vi.stubGlobal('sessionStorage', { clear: vi.fn(), removeItem: vi.fn() })
      const invoke = vi.fn<(command: string) => Promise<void>>(async (command) => {
        if (command === 'device_values_clear') throw new Error('device store unavailable')
      })
      vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke } })
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      await signOut()

      expect(steps.at(-1)).toBe('/anmelden')
      expect(localStorage.getItem('vf-device-clear-pending')).toBe('1')
    })

    it('can end on another page', async () => {
      const { steps } = setup(async () => ({ error: null }))

      await signOut('/konto-loeschen?geloescht=1')

      expect(steps.at(-1)).toBe('/konto-loeschen?geloescht=1')
    })
  })
})
