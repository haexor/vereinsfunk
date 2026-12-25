import { computed, reactive, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrandAssetRowSchema } from '../utils/brandPageRows'
import { SignedBrandAssetUrlSchema, useBrandAssets } from './useBrandAssets'

const ASSET_ID = '10000000-0000-4000-8000-000000000001'

function validAssetRow() {
  return {
    id: ASSET_ID,
    department_id: null,
    team_id: null,
    kind: 'frame',
    object_path: `organizations/${ASSET_ID}/frames/club-frame.png`,
    status: 'ready',
    font_family: null,
    font_weight: null,
    font_style: null,
    license_holder: null,
    created_at: '2026-08-29T04:24:36.000Z',
  }
}

describe('brand asset Supabase responses', () => {
  it('accepts a complete selectable asset row', () => {
    expect(BrandAssetRowSchema.safeParse(validAssetRow()).success).toBe(true)
  })

  it('rejects an asset row without a usable object path', () => {
    expect(BrandAssetRowSchema.safeParse({ ...validAssetRow(), object_path: '' }).success).toBe(false)
  })

  it('rejects malformed signed URLs before they enter the asset cache', () => {
    expect(SignedBrandAssetUrlSchema.safeParse({ signedUrl: 'not-a-url' }).success).toBe(false)
  })
})

describe('logo changes', () => {
  const refreshBrandRevision = vi.fn()

  beforeEach(() => {
    refreshBrandRevision.mockClear()
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useBrandRevision', () => ({ refreshBrandRevision }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function mountAssets(request: () => Promise<unknown>, org = {}, options = {}) {
    return useBrandAssets({
      api: { request },
      supabase: {},
      organizationId: computed(() => ASSET_ID),
      org: reactive(org),
      activeLevel: ref('organization'),
      activeDepartmentId: ref(null),
      activeTeamId: ref(null),
      activeDepartmentOverride: computed(() => null),
      activeTeamOverride: computed(() => null),
      reload: async () => undefined,
      logoLocked: computed(() => false),
      save: async () => undefined,
      ...options,
    } as unknown as Parameters<typeof useBrandAssets>[0])
  }
  const upload = () => ({ target: { files: [new File(['x'], 'logo.png')], value: '' } }) as unknown as Event

  it('tells the shell about an uploaded and a removed logo', async () => {
    const assets = mountAssets(async () => ({ id: ASSET_ID }))

    await assets.uploadAsset(upload(), 'logo_primary')
    expect(refreshBrandRevision).toHaveBeenCalledTimes(1)
    await assets.deleteAsset(ASSET_ID)
    expect(refreshBrandRevision).toHaveBeenCalledTimes(2)
  })

  describe('the first uploaded logo', () => {
    const uploaded = { id: ASSET_ID }

    it('is selected and saved right away', async () => {
      const org = reactive({ logoAssetId: null as string | null })
      const save = vi.fn(async () => undefined)
      await mountAssets(async () => uploaded, org, { save }).uploadLogo(upload())
      expect(org.logoAssetId).toBe(ASSET_ID)
      expect(save).toHaveBeenCalledOnce()
    })

    it('does not replace a selected logo or a locked one', async () => {
      const save = vi.fn(async () => undefined)
      await mountAssets(async () => uploaded, { logoAssetId: 'altes-logo' }, { save }).uploadLogo(upload())
      await mountAssets(async () => uploaded, { logoAssetId: null }, { save, logoLocked: computed(() => true) }).uploadLogo(upload())
      expect(save).not.toHaveBeenCalled()
    })

    it('is left alone when the person switched the group during the upload', async () => {
      const save = vi.fn(async () => undefined)
      const activeLevel = ref('organization')
      const activeDepartmentId = ref<string | null>(null)
      const department = reactive({ logoAssetId: null as string | null })
      const reload = async () => { activeLevel.value = 'department'; activeDepartmentId.value = 'handball' }
      await mountAssets(async () => uploaded, { logoAssetId: null }, { save, reload, activeLevel, activeDepartmentId, activeDepartmentOverride: computed(() => department) }).uploadLogo(upload())
      expect([department.logoAssetId, save.mock.calls.length]).toEqual([null, 0])
    })
  })

  it('stays quiet when the change failed', async () => {
    const assets = mountAssets(async () => { throw new Error('offline') })

    await assets.uploadAsset(upload(), 'logo_primary')
    await assets.deleteAsset(ASSET_ID)

    expect(refreshBrandRevision).not.toHaveBeenCalled()
  })
})
