import { computed, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBrandPageData } from './useBrandPageData'
import { useLatestRequest } from './useLatestRequest'

describe('useBrandPageData', () => {
  const request = vi.fn(async () => ({}))
  let mayManage = true
  let result: { data: unknown; error: unknown }

  beforeEach(() => {
    request.mockClear()
    result = { data: null, error: null }
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('useCan', () => mayManage)
    mayManage = true
    vi.stubGlobal('reactive', reactive)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useLatestRequest', useLatestRequest)
    vi.stubGlobal('useBrandRevision', () => ({ refreshBrandRevision: () => undefined }))
  })
  afterEach(() => { vi.unstubAllGlobals() })

  function setup(level = 'organization') {
    const from = (table: string) => {
      const answer = async () => ({ ...result, data: result.error ? null : table === 'organization_brand_profiles' ? null : [] })
      const query = {
        select: () => query, eq: () => query, is: () => query, order: () => query, maybeSingle: () => query,
        then: (resolve: (value: unknown) => unknown) => answer().then(resolve),
      }
      return query
    }
    return useBrandPageData({
      api: { request }, supabase: { from },
      organizationId: computed(() => 'B'), activeLevel: computed(() => level), activeDepartmentId: computed(() => null),
      overrides: { departmentOverrides: ref({}), teamOverrides: ref({}), overrideFor: vi.fn() },
      onAssetsLoaded: () => undefined,
    } as unknown as Parameters<typeof useBrandPageData>[0])
  }

  it('speichert nicht, solange noch die Werte des vorigen Vereins im Formular stehen', async () => {
    const page = setup()
    const loading = page.loadAll()

    await page.save()
    expect(request).not.toHaveBeenCalled()

    await loading
    await page.save()
    expect(request).toHaveBeenCalledWith('/v1/organizations/B/brand', expect.objectContaining({ method: 'PUT' }))
  })

  it('hakt nach dem Speichern den Einrichtungsschritt ab, wenn die Person den Verein verwaltet', async () => {
    const step = '/v1/onboarding/steps/branding/complete'
    const page = setup()
    await page.loadAll()
    await page.save()
    expect(request).toHaveBeenCalledWith(step, { method: 'POST', body: { organizationId: 'B' } })

    request.mockClear()
    mayManage = false
    await page.save()
    expect(request).not.toHaveBeenCalledWith(step, expect.anything())
  })

  it('meldet eine gespeicherte Marke nicht als Fehler, wenn nur das Abhaken scheitert', async () => {
    request.mockImplementation(async (...args: unknown[]) => { if (String(args[0]).includes('onboarding')) throw new Error('offline'); return {} })
    const page = setup()
    await page.loadAll()
    await page.save()
    expect(page.errorMessage.value).toBe('')
    request.mockImplementation(async () => ({}))
  })

  it('sperrt das Logo dort, wo es sich nicht speichern laesst', () => {
    expect(setup().logoLocked.value).toBe(false)
    const department = setup('department')
    department.org.allowDepartmentOverrides = true
    department.org.lockedFields = []
    expect(department.logoLocked.value).toBe(false)
    department.org.allowDepartmentOverrides = false
    expect(department.logoLocked.value).toBe(true)
    department.org.allowDepartmentOverrides = true
    department.org.lockedFields = ['logoAssetId']
    expect(department.logoLocked.value).toBe(true)
    // Fuer Mannschaften gibt es noch keine Speicherroute.
    expect(setup('team').logoLocked.value).toBe(true)
  })

  it('speichert nach einem fehlgeschlagenen Laden nicht', async () => {
    result.error = { message: 'offline' }
    const page = setup()
    await page.loadAll()

    await page.save()

    expect(page.loadError.value).toBe(true)
    expect(request).not.toHaveBeenCalled()
  })
})
