import { afterEach, describe, expect, it, vi } from 'vitest'
import { continueSignedIn } from './continueSignedIn'

function setup(refreshSession: () => Promise<unknown>) {
  const mocks = { refreshSession: vi.fn(refreshSession), navigateTo: vi.fn(async () => undefined), replace: vi.fn() }
  vi.stubGlobal('refreshSession', mocks.refreshSession)
  vi.stubGlobal('navigateTo', mocks.navigateTo)
  vi.stubGlobal('window', { location: { replace: mocks.replace } })
  return mocks
}

describe('continueSignedIn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the session afresh before it opens the target', async () => {
    const { refreshSession, navigateTo, replace } = setup(async () => undefined)
    await continueSignedIn('/kalender')
    expect(refreshSession.mock.invocationCallOrder[0]).toBeLessThan(navigateTo.mock.invocationCallOrder[0]!)
    expect(navigateTo).toHaveBeenCalledWith('/kalender', { replace: true })
    expect(replace).not.toHaveBeenCalled()
  })

  it('lets a full page load show the error when the session does not load', async () => {
    const { navigateTo, replace } = setup(async () => { throw new Error('offline') })
    await continueSignedIn('/kalender')
    expect(navigateTo).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('/kalender')
  })
})
