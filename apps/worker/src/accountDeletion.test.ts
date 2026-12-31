import { describe, expect, it, vi } from 'vitest'
import { finishAccountDeletions } from './accountDeletion.js'

describe('finishAccountDeletions', () => {
  it('removes the access of every pending account, even when one fails', async () => {
    const removeAccess = vi.fn(async (id: string) => { if (id === 'a') throw new Error('auth unreachable') })
    const log = vi.fn()

    await finishAccountDeletions({ listPending: async () => ['a', 'b'], removeAccess, log })

    expect(removeAccess.mock.calls).toEqual([['a'], ['b']])
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ accountId: 'a' }), 'account deletion: auth user could not be removed')
  })

  it('reports a failing lookup instead of looking healthy', async () => {
    const removeAccess = vi.fn()
    await expect(finishAccountDeletions({ listPending: async () => { throw new Error('database down') }, removeAccess, log: vi.fn() })).rejects.toThrow('database down')
    expect(removeAccess).not.toHaveBeenCalled()
  })
})
