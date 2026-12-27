import { computed, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBrandPageData } from './useBrandPageData'
import { useBrandOverrides } from './useBrandOverrides'
import { useLatestRequest } from './useLatestRequest'

const DEPARTMENT = '10000000-0000-4000-8000-000000000001'
const TEAM = '20000000-0000-4000-8000-000000000001'
const LOGO = '30000000-0000-4000-8000-000000000001'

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

  const departmentRow = {
    department_id: DEPARTMENT, primary_color: null, accent_color: null, logo_asset_id: null, website_url: null,
    display_font_asset_id: null, body_font_asset_id: null, allow_team_overrides: true, locked_fields: ['accentColor'],
  }
  let rows: Record<string, unknown[]> = {}
  let brandRow: unknown = null
  beforeEach(() => { rows = {}; brandRow = null })

  function setup(level = 'organization', current = ref(level)) {
    const organization = ref('B')
    const from = (table: string) => {
      const answer = async () => ({ ...result, data: result.error ? null : table === 'organization_brand_profiles' ? brandRow : rows[table] ?? [] })
      const query = {
        select: () => query, eq: () => query, is: () => query, order: () => query, maybeSingle: () => query,
        then: (resolve: (value: unknown) => unknown) => answer().then(resolve),
      }
      return query
    }
    const overrides = useBrandOverrides()
    const page = useBrandPageData({
      api: { request }, supabase: { from },
      organizationId: computed(() => organization.value), activeLevel: computed(() => current.value),
      activeDepartmentId: computed(() => current.value === 'organization' ? null : DEPARTMENT),
      activeTeamId: computed(() => current.value === 'team' ? TEAM : null),
      overrides,
      onAssetsLoaded: () => undefined,
    } as unknown as Parameters<typeof useBrandPageData>[0])
    return Object.assign(page, { overrides, organization })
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
    const team = setup('team')
    team.overrides.overrideFor(DEPARTMENT).allowTeamOverrides = false
    expect(team.logoLocked.value).toBe(true)
  })

  it('speichert nach einem fehlgeschlagenen Laden nicht', async () => {
    result.error = { message: 'offline' }
    const page = setup()
    await page.loadAll()

    await page.save()

    expect(page.loadError.value).toBe(true)
    expect(request).not.toHaveBeenCalled()
  })

  it('speichert die Mannschaft ohne die Felder, die Verein oder Abteilung sperren', async () => {
    rows = { department_brand_profiles: [departmentRow] }
    const page = setup('team')
    await page.loadAll()
    page.overrides.teamOverrideFor(TEAM).primaryColor = '#ff0000'
    await page.save()
    expect(request).toHaveBeenCalledWith(`/v1/teams/${TEAM}/brand`, {
      method: 'PUT', body: { primaryColor: '#ff0000', logoAssetId: null, displayFontAssetId: null, bodyFontAssetId: null },
    })
  })

  it('merkt Aenderungen und verwirft sie auf Wunsch', async () => {
    const page = setup()
    await page.loadAll()
    expect(page.dirty.value).toBe(false)
    page.org.primaryColor = '#ff0000'
    expect(page.dirty.value).toBe(true)
    page.discard()
    expect(page.org.primaryColor).toBe('#163a2c')
    expect(page.dirty.value).toBe(false)
  })

  it('behaelt ungespeicherte Aenderungen ueber ein Neuladen und einen Vereinswechsel', async () => {
    const page = setup()
    await page.loadAll()
    page.org.primaryColor = '#ff0000'
    await page.loadAll()
    expect(page.org.primaryColor).toBe('#ff0000')

    page.organization.value = 'C'
    await page.loadAll()
    expect(page.org.primaryColor).toBe('#163a2c')

    page.organization.value = 'B'
    await page.loadAll()
    expect(page.org.primaryColor).toBe('#ff0000')
  })

  it('gilt nach dem Speichern als unveraendert', async () => {
    const page = setup()
    await page.loadAll()
    page.org.primaryColor = '#ff0000'
    await page.save()
    expect(page.dirty.value).toBe(false)
    expect(page.hasUnsaved()).toBe(false)
  })

  it('setzt eine Abteilung wieder auf die Marke darueber zurueck', async () => {
    rows = { department_brand_profiles: [{ ...departmentRow, primary_color: '#ff0000' }] }
    const page = setup('department')
    await page.loadAll()
    await page.reset()
    expect(request).toHaveBeenCalledWith(`/v1/departments/${DEPARTMENT}/brand`, {
      method: 'PUT',
      body: {
        allowTeamOverrides: true, lockedFields: ['accentColor'], primaryColor: null, accentColor: null,
        logoAssetId: null, websiteUrl: null, displayFontAssetId: null, bodyFontAssetId: null,
      },
    })
  })

  it('speichert fuer die Erkennung nur die Adresse, nicht den Entwurf', async () => {
    const page = setup()
    await page.loadAll()
    page.org.primaryColor = '#ff0000'
    page.org.websiteUrl = 'https://a.example'
    await page.saveWebsite()
    expect(request).toHaveBeenCalledWith('/v1/organizations/B/brand', {
      method: 'PUT', body: expect.objectContaining({ primaryColor: '#163a2c', websiteUrl: 'https://a.example' }),
    })
    expect(page.dirty.value).toBe(true)
  })

  it('merkt sich beim Speichern, was gesendet wurde, auch wenn inzwischen weitergearbeitet wird', async () => {
    const page = setup()
    await page.loadAll()
    page.org.primaryColor = '#ff0000'
    const saving = page.save()
    page.org.primaryColor = '#00ff00'
    await saving
    expect(page.org.primaryColor).toBe('#00ff00')
    expect(page.dirty.value).toBe(true)
  })

  it('speichert beim Gruppenwechsel waehrend des Speicherns nicht den Entwurf der neuen Gruppe als erledigt', async () => {
    const level = ref('organization')
    const page = setup('organization', level)
    await page.loadAll()
    const saving = page.save()
    level.value = 'department'
    page.overrides.overrideFor(DEPARTMENT).primaryColor = '#ff0000'
    await saving
    expect(page.overrides.readOverride(DEPARTMENT).primaryColor).toBe('#ff0000')
    expect(page.dirty.value).toBe(true)
  })

  it('setzt beim Zuruecksetzen auch gesperrte Felder leer', async () => {
    brandRow = {
      primary_color: '#163a2c', accent_color: '#caff4a', background_color: '#f6f4ec', text_color: '#122820',
      on_primary_color: '#ffffff', display_font_key: 'manrope', body_font_key: 'dm_sans', display_font_asset_id: null,
      body_font_asset_id: null, logo_asset_id: null, website_url: null, allow_department_overrides: true,
      locked_fields: ['logoAssetId'],
    }
    rows = { department_brand_profiles: [{ ...departmentRow, logo_asset_id: LOGO }] }
    const page = setup('department')
    await page.loadAll()
    await page.reset()
    expect(request).toHaveBeenCalledWith(`/v1/departments/${DEPARTMENT}/brand`, {
      method: 'PUT', body: expect.objectContaining({ logoAssetId: null }),
    })
  })

  it('vergisst im Entwurf ein Logo, das es nicht mehr gibt', async () => {
    const page = setup()
    await page.loadAll()
    page.org.logoAssetId = LOGO
    await page.loadAll()
    expect(page.org.logoAssetId).toBeNull()
  })

  it('kennt die gespeicherte eigene Marke unabhaengig vom Entwurf', async () => {
    rows = { department_brand_profiles: [{ ...departmentRow, primary_color: '#ff0000' }] }
    const page = setup('department')
    await page.loadAll()
    page.overrides.overrideFor(DEPARTMENT).primaryColor = null
    expect(page.hasSavedBrand.value).toBe(true)
  })

  it('speichert beim Zuruecksetzen keinen ungespeicherten Schalter mit', async () => {
    rows = { department_brand_profiles: [{ ...departmentRow, primary_color: '#ff0000' }] }
    const page = setup('department')
    await page.loadAll()
    page.overrides.overrideFor(DEPARTMENT).allowTeamOverrides = false
    await page.reset()
    expect(request).toHaveBeenCalledWith(`/v1/departments/${DEPARTMENT}/brand`, {
      method: 'PUT', body: expect.objectContaining({ allowTeamOverrides: true, primaryColor: null }),
    })
    expect(page.overrides.readOverride(DEPARTMENT).allowTeamOverrides).toBe(false)
    expect(page.dirty.value).toBe(true)
  })
})
