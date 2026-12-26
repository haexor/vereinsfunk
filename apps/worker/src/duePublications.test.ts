import { describe, expect, it, vi } from 'vitest'
import { runDuePublications, type DuePublicationDependencies } from './duePublications.js'

const run = async (options: Partial<DuePublicationDependencies>) => {
  const log = vi.fn()
  await runDuePublications({ listDue: async () => ({ ids: [], overdue: 0 }), execute: async () => ({ status: 200, error: null }), log, ...options })
  return log.mock.calls
}

describe('runDuePublications', () => {
  it('starts every due publication once and counts the results', async () => {
    const execute = vi.fn(async (id: string) => (id === 'b' ? { status: 409, error: 'media_gate_blocked' } : id === 'c' ? { status: 502, error: 'publish_failed' } : { status: 200, error: null }))
    const calls = await run({ listDue: async () => ({ ids: ['a', 'b', 'c', 'd', 'e', 'f'], overdue: 2 }), execute })

    expect(execute.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(calls).toEqual([[{ due: 6, sent: 4, refused: 1, failed: 1, overdue: 2 }, 'due publications processed']])
  })

  it('goes on when a single call breaks', async () => {
    const execute = vi.fn(async (id: string) => { if (id === 'a') throw new Error('timeout'); return { status: 200, error: null } })
    const calls = await run({ listDue: async () => ({ ids: ['a', 'b'], overdue: 0 }), execute })

    expect(calls.at(-1)).toEqual([{ due: 2, sent: 1, refused: 0, failed: 1, overdue: 0 }, 'due publications processed'])
  })

  it('stops asking once publishing is switched off', async () => {
    const execute = vi.fn(async () => ({ status: 503, error: 'publishing_disabled' }))
    const calls = await run({ listDue: async () => ({ ids: Array.from({ length: 50 }, (_, index) => String(index)), overdue: 0 }), execute })

    expect(execute.mock.calls.length).toBeLessThanOrEqual(4)
    expect(calls).toEqual([[{ due: 50, overdue: 0 }, 'publishing is disabled, due publications left alone']])
  })

  it('fails the run when the key is wrong, instead of looking healthy', async () => {
    await expect(run({ listDue: async () => ({ ids: ['a'], overdue: 0 }), execute: async () => ({ status: 401, error: 'unauthorized' }) })).rejects.toThrow('INTERNAL_API_TOKEN')
  })

  it('stays quiet when there is nothing to do', async () => {
    expect(await run({})).toEqual([])
  })
})
