import { AuthApiError, AuthRetryableFetchError, type Session } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetNativeSession, keepSessionToken, openNativeSession, restoreNativeSession } from './nativeSession'

const native = vi.hoisted(() => ({ readSessionToken: vi.fn(), writeSessionToken: vi.fn(), clearSessionToken: vi.fn() }))
vi.mock('./nativeApp', () => native)

type Listener = (event: string, session: Session | null) => Promise<void>
function fakeAuth(result: unknown = { error: null }) {
  let listener: Listener = async () => undefined
  const auth = { refreshSession: vi.fn(async () => result), onAuthStateChange: (next: Listener) => { listener = next } }
  return { auth: auth as never, refreshSession: auth.refreshSession, emit: (event: string, token: string | null) => listener(event, token ? { refresh_token: token } as Session : null) }
}

describe('nativeSession', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    native.writeSessionToken.mockResolvedValue(undefined)
    native.clearSessionToken.mockResolvedValue(undefined)
    for (const name of ['sessionStorage', 'localStorage']) {
      const values = new Map<string, string>()
      vi.stubGlobal(name, { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) }, clear: vi.fn(() => values.clear()) })
    }
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('starts with the kept token', async () => {
    native.readSessionToken.mockResolvedValue('alt')
    expect(await openNativeSession()).toMatchObject({ token: 'alt', hasKeystore: true })
    const { auth, refreshSession } = fakeAuth()
    expect(await restoreNativeSession(auth, 'alt')).toBe('ready')
    expect(refreshSession).toHaveBeenCalledWith({ refresh_token: 'alt' })
    expect(native.clearSessionToken).not.toHaveBeenCalled()
  })

  it('keeps the session in the window without a keystore', async () => {
    native.readSessionToken.mockRejectedValue('unavailable')
    expect(await openNativeSession()).toEqual({ storage: sessionStorage, token: null, hasKeystore: false })
  })

  it('keeps every new token once and none of the events without a session', async () => {
    const { auth, emit } = fakeAuth()
    keepSessionToken(auth)
    await emit('INITIAL_SESSION', null)
    await emit('SIGNED_IN', 'a')
    await emit('USER_UPDATED', 'a')
    await emit('TOKEN_REFRESHED', 'b')
    await emit('SIGNED_OUT', null)
    expect(native.writeSessionToken.mock.calls).toEqual([['a'], ['b']])
    expect(native.clearSessionToken).not.toHaveBeenCalled()
  })

  it('does not fail or log the token when the keystore refuses it', async () => {
    native.writeSessionToken.mockRejectedValue('unavailable')
    const { auth, emit } = fakeAuth()
    keepSessionToken(auth)
    await emit('SIGNED_IN', 'geheim')
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('geheim')
  })

  it.each([
    ['the network is down', new AuthRetryableFetchError('fetch failed', 0)],
    ['the service is overloaded', new AuthApiError('slow down', 429, 'over_request_rate_limit')],
    ['the service fails', new AuthApiError('broken', 500, 'unexpected_failure')],
    ['a proxy answers', new AuthApiError('not found', 404, undefined)],
  ])('keeps the token when %s', async (_name, error) => {
    expect(await restoreNativeSession(fakeAuth({ error }).auth, 'alt')).toBe('offline')
    expect(native.clearSessionToken).not.toHaveBeenCalled()
  })

  it('drops a token that the service rejects', async () => {
    const error = new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found')
    expect(await restoreNativeSession(fakeAuth({ error }).auth, 'alt')).toBe('ready')
    expect(native.clearSessionToken).toHaveBeenCalledOnce()
  })

  it('forgets everything on sign-out, even when the keystore refuses', async () => {
    native.readSessionToken.mockResolvedValue(null)
    native.clearSessionToken.mockRejectedValue('unavailable')
    const { storage } = await openNativeSession()
    await storage.setItem('sb-auth-token', 'x')
    await forgetNativeSession()
    expect(await storage.getItem('sb-auth-token')).toBeNull()
    expect(sessionStorage.clear).toHaveBeenCalledOnce()
  })

  it('keeps the session in the window when the keystore refuses to save', async () => {
    native.readSessionToken.mockResolvedValue(null)
    native.writeSessionToken.mockRejectedValue('unavailable')
    const { storage } = await openNativeSession()
    await storage.setItem('sb-auth-token', 'sitzung')
    const { auth, emit } = fakeAuth()
    keepSessionToken(auth)
    await emit('SIGNED_IN', 'a')
    expect(sessionStorage.getItem('sb-auth-token')).toBe('sitzung')
    expect(native.clearSessionToken).toHaveBeenCalledOnce()
    expect(await openNativeSession()).toEqual({ storage: sessionStorage, token: null, hasKeystore: false })
    await forgetNativeSession()
  })

  it('never uses a token again that sign-out could not delete', async () => {
    let storedToken: string | null = 'alt'
    native.readSessionToken.mockImplementation(async () => storedToken)
    native.writeSessionToken.mockImplementation(async (token: string) => { storedToken = token })
    native.clearSessionToken.mockRejectedValue('unavailable')
    await forgetNativeSession()
    expect(await openNativeSession()).toMatchObject({ token: null, hasKeystore: false })
    native.clearSessionToken.mockImplementation(async () => { storedToken = null })
    expect(await openNativeSession()).toMatchObject({ token: null, hasKeystore: true })
    await forgetNativeSession()
    const { auth, emit } = fakeAuth()
    keepSessionToken(auth)
    await emit('SIGNED_IN', 'neu')
    expect(await openNativeSession()).toMatchObject({ token: 'neu' })
  })
})
