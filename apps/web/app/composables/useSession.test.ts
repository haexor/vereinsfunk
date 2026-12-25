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

  it('forgets the group branding on sign-out before leaving for the login page', async () => {
    const steps: string[] = []
    vi.stubGlobal('useState', <T>(_key: string, init: () => T) => ref(init()))
    vi.stubGlobal('useSupabaseClient', () => ({ auth: { signOut: async () => { steps.push('signOut') } } }))
    vi.stubGlobal('forgetBrands', async () => { steps.push('forgetBrands') })
    vi.stubGlobal('navigateTo', async (path: string) => { steps.push(path) })

    await signOut()

    expect(steps).toEqual(['signOut', 'forgetBrands', '/anmelden'])
  })
})
