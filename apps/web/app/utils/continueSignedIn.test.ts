import { afterEach, describe, expect, it, vi } from 'vitest'
import { continueSignedIn } from './continueSignedIn'

const pending = { page: 'anmelden', email: 'Lena@example.local', sentAt: 1 } as const

function setup(email: string | null, refreshSession: () => Promise<unknown> = async () => ({ value: {} })) {
  const mocks = { navigateTo: vi.fn(async () => undefined), replace: vi.fn(), removeItem: vi.fn() }
  vi.stubGlobal('useSupabaseClient', () => ({ auth: { getSession: async () => ({ data: { session: email ? { user: { email } } : null } }) } }))
  vi.stubGlobal('refreshSession', refreshSession)
  vi.stubGlobal('navigateTo', mocks.navigateTo)
  vi.stubGlobal('document', { cookie: 'x=1; sb-session=true' })
  vi.stubGlobal('window', { location: { replace: mocks.replace } })
  vi.stubGlobal('sessionStorage', { removeItem: mocks.removeItem })
  return mocks
}

describe('continueSignedIn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([pending, null])('loads the target afresh and forgets the code (%j)', async (waiting) => {
    const { replace, removeItem } = setup('lena@example.local')
    expect(await continueSignedIn('/kalender', waiting)).toBe(true)
    expect(replace).toHaveBeenCalledWith('/kalender')
    expect(removeItem).toHaveBeenCalledWith('vf:pending-code')
  })

  it('does not reload without the cookie hint, because the server would send it back here', async () => {
    const { navigateTo, replace, removeItem } = setup('lena@example.local')
    vi.stubGlobal('document', { cookie: '' })
    expect(await continueSignedIn('/kalender', null)).toBe(true)
    expect(navigateTo).toHaveBeenCalledWith('/kalender', { replace: true })
    expect(replace).not.toHaveBeenCalled()
    expect(removeItem).toHaveBeenCalledWith('vf:pending-code')
  })

  it.each([
    ['signed out', null, async () => ({ value: null }), true],
    ['signed in with another account', 'jonas@example.local', async () => ({ value: {} }), true],
    ['signed out on the server', 'lena@example.local', async () => ({ value: null }), true],
    ['unable to load the session', 'lena@example.local', async () => { throw new Error('offline') }, false],
  ] as const)('keeps the code step while %s', async (_case, email, refreshSession, result) => {
    const { replace, removeItem } = setup(email, refreshSession)
    expect(await continueSignedIn('/kalender', pending)).toBe(result)
    expect(replace).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
  })
})
