import { afterEach, describe, expect, it, vi } from 'vitest'
import { continueSignedIn } from './continueSignedIn'

const pending = { page: 'anmelden', email: 'Lena@example.local', sentAt: 1 } as const

function setup(email: string | null, refreshSession: () => Promise<unknown> = async () => undefined) {
  const mocks = { refreshSession: vi.fn(refreshSession), navigateTo: vi.fn(async () => undefined), removeItem: vi.fn() }
  vi.stubGlobal('useSupabaseClient', () => ({ auth: { getSession: async () => ({ data: { session: email ? { user: { email } } : null } }) } }))
  vi.stubGlobal('refreshSession', mocks.refreshSession)
  vi.stubGlobal('navigateTo', mocks.navigateTo)
  vi.stubGlobal('sessionStorage', { removeItem: mocks.removeItem })
  return mocks
}

describe('continueSignedIn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([pending, null])('loads the session afresh, opens the target and forgets the code (%j)', async (waiting) => {
    const { refreshSession, navigateTo, removeItem } = setup('lena@example.local')
    expect(await continueSignedIn('/kalender', waiting)).toBe(true)
    expect(refreshSession.mock.invocationCallOrder[0]).toBeLessThan(navigateTo.mock.invocationCallOrder[0]!)
    expect(navigateTo).toHaveBeenCalledWith('/kalender', { replace: true })
    expect(removeItem).toHaveBeenCalledWith('vf:pending-code')
  })

  it.each([null, 'jonas@example.local'])('keeps the code step while signed in as %j', async (email) => {
    const { navigateTo, removeItem } = setup(email)
    expect(await continueSignedIn('/kalender', pending)).toBe(true)
    expect(navigateTo).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
  })

  it('reports a session that does not load and keeps the code for the next try', async () => {
    const { navigateTo, removeItem } = setup('lena@example.local', async () => { throw new Error('offline') })
    expect(await continueSignedIn('/kalender', pending)).toBe(false)
    expect(navigateTo).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
  })
})
