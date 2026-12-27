import { computed, effectScope, nextTick, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScopedLoad } from './useLatestRequest'
import { useClubStructure } from './useClubStructure'

describe('useClubStructure', () => {
  let organizationId = ref('A')
  const request = vi.fn()

  beforeEach(() => {
    organizationId = ref('A')
    request.mockReset().mockImplementation(async (path: string) => (path.endsWith('group-sizes') ? { sizes: [{ scope: 'organization', scopeId: organizationId.value, people: 3 }] } : []))
    const query = { select: () => query, eq: () => query, order: () => query, throwOnError: async () => ({ data: [] }) }
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useApiClient', () => ({ request }))
    vi.stubGlobal('useSupabaseClient', () => ({ from: () => query }))
    vi.stubGlobal('useActiveScope', async () => ({ organizationId, departmentId: ref(null), organization: computed(() => ({ organizationId: organizationId.value, organizationName: `Verein ${organizationId.value}` })) }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('loads the groups and loads again for another club', async () => {
    const page = effectScope()
    const { groups } = (await page.run(() => useClubStructure()))!
    expect(groups.value.map(({ name, people }) => [name, people])).toEqual([['Verein A', 3]])
    organizationId.value = 'B'
    await vi.waitFor(() => expect(groups.value.map(({ name }) => name)).toEqual(['Verein B']))
    page.stop()
  })

  it('still shows the groups when only the numbers are missing', async () => {
    request.mockImplementation(async (path: string) => { if (path.endsWith('group-sizes')) throw new Error('down'); return [] })
    const page = effectScope()
    const { groups, loadError } = (await page.run(() => useClubStructure()))!
    expect([groups.value.map(({ people }) => people), loadError.value]).toEqual([[null], ''])
    page.stop()
  })

  it('stops reloading after the owning page is gone', async () => {
    const page = effectScope()
    await page.run(() => useClubStructure())
    request.mockClear()
    page.stop()
    organizationId.value = 'C'
    await nextTick()
    expect(request).not.toHaveBeenCalled()
  })
})
