import { describe, expect, it, vi } from 'vitest'
import { ConsentRowsSchema, cleanUpCardPhotos, type CardPhotoToCheck } from './cardPhotoCleanup.js'

const photo = (id: string, isAllowed: boolean): CardPhotoToCheck => ({ id, paths: [`${id}.webp`], isAllowed })

describe('cleanUpCardPhotos', () => {
  it('deletes every photo without a consent, page by page, even when one fails', async () => {
    const pages: Record<string, CardPhotoToCheck[]> = { '': [photo('a', false), photo('b', true)], b: [photo('c', false)], c: [] }
    const remove = vi.fn(async ({ id }: CardPhotoToCheck) => { if (id === 'a') throw new Error('storage down') })
    const log = vi.fn()

    await cleanUpCardPhotos({ loadPage: async (after) => pages[after ?? '']!, remove, log })

    expect(remove.mock.calls.map(([row]) => row.id)).toEqual(['a', 'c'])
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ photoId: 'a' }), 'card photo without consent could not be deleted')
  })

  it('reads a consent from before structured scopes', () => {
    const row = { directory_person_id: '12000000-6000-4000-8000-000000000001', guardian_confirmed: false, signer_role: null, superseded_by: null, revoked_at: null, valid_from: null, valid_until: null }
    expect(ConsentRowsSchema.parse([{ ...row, scope_structured: {} }])[0]!.scope_structured).toEqual({})
  })

  it('reports a failing lookup instead of looking healthy', async () => {
    const remove = vi.fn()
    await expect(cleanUpCardPhotos({ loadPage: async () => { throw new Error('database down') }, remove, log: vi.fn() })).rejects.toThrow('database down')
    expect(remove).not.toHaveBeenCalled()
  })
})
