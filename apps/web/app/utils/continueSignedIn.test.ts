import { afterEach, describe, expect, it, vi } from 'vitest'
import { continueSignedIn } from './continueSignedIn'

function setup(refreshSession: () => Promise<unknown>) {
  const mocks = { refreshSession: vi.fn(refreshSession), navigateTo: vi.fn(async () => undefined) }
  vi.stubGlobal('refreshSession', mocks.refreshSession)
  vi.stubGlobal('navigateTo', mocks.navigateTo)
  return mocks
}

describe('continueSignedIn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the session afresh before it opens the target', async () => {
    const { refreshSession, navigateTo } = setup(async () => undefined)
    expect(await continueSignedIn('/kalender')).toBe('')
    expect(refreshSession.mock.invocationCallOrder[0]).toBeLessThan(navigateTo.mock.invocationCallOrder[0]!)
    expect(navigateTo).toHaveBeenCalledWith('/kalender', { replace: true })
  })

  it('stays on the page with a message when the session does not load', async () => {
    const { navigateTo } = setup(async () => { throw new Error('offline') })
    expect(await continueSignedIn('/kalender')).toContain('nicht laden')
    expect(navigateTo).not.toHaveBeenCalled()
  })
})
