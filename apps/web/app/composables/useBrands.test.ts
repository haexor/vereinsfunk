import { computed, effectScope, nextTick, ref, watch, type EffectScope, type Ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveScope } from './useScope'
import type { SessionState } from './useSession'
import { forgetBrands, useBrands } from './useBrands'
import { useScopedLoad } from './useLatestRequest'

const ORGANIZATION_ID = '10000000-0000-4000-8000-000000000001'
const DEPARTMENT_ID = '10000000-0000-4000-8000-000000000002'
const TEAM_ID = '10000000-0000-4000-8000-000000000003'
const CLUB_LOGO_ID = '10000000-0000-4000-8000-000000000004'
const TEAM_LOGO_ID = '10000000-0000-4000-8000-000000000005'

const club: ActiveScope = { organizationId: ORGANIZATION_ID, departmentId: null, teamId: null }
const team: ActiveScope = { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID }
const CLUB_COLORS = { primaryColor: '#102030', accentColor: '#a0b0c0' }
const TEAM_COLORS = { primaryColor: '#304050', accentColor: '#a0b0c0' }
const OLD_COLORS = { primaryColor: '#aa0000', accentColor: '#ffffff' }
const DEFAULT_COLORS = { primaryColor: '#163a2c', accentColor: '#caff4a' }

function logoRow(id: string, teamId: string | null) {
  return {
    id, organization_id: ORGANIZATION_ID, department_id: teamId && DEPARTMENT_ID, team_id: teamId,
    kind: 'logo_primary', object_path: `logos/${id}.png`, status: 'ready',
  }
}

describe('useBrands', () => {
  let tables: Record<string, unknown[]>
  let queryError: Error | null
  let queryGate: Promise<unknown> | null
  let queries: string[]
  let downloads: string[]
  let downloadError: Error | null
  let cookie: Ref<unknown>
  let revision: Ref<number>
  let states: Map<string, Ref<unknown>>
  let storage: Map<string, string>
  let component: EffectScope
  let rootStyle: Map<string, string>
  const session = ref<SessionState | null>(null)

  beforeEach(() => {
    tables = {
      organization_brand_profiles: [{
        organization_id: ORGANIZATION_ID, primary_color: '#102030', accent_color: '#a0b0c0',
        logo_asset_id: CLUB_LOGO_ID, allow_department_overrides: true, locked_fields: [],
      }],
      department_brand_profiles: [],
      team_brand_profiles: [{ team_id: TEAM_ID, primary_color: '#304050', accent_color: null, logo_asset_id: TEAM_LOGO_ID }],
      brand_assets: [logoRow(CLUB_LOGO_ID, null), logoRow(TEAM_LOGO_ID, TEAM_ID)],
    }
    queryError = null
    queryGate = null
    queries = []
    downloads = []
    downloadError = null
    cookie = ref(null)
    revision = ref(0)
    states = new Map()
    storage = new Map()
    component = effectScope()
    rootStyle = new Map()
    session.value = {
      userId: 'person-1', displayName: 'Lena', avatarPath: null, isPlatformAdmin: false, isDefaultAdmin: false,
      scopes: [{
        organizationId: ORGANIZATION_ID, organizationName: 'SV Beispiel', organizationTimezone: 'Europe/Berlin', organizationRoles: [],
        departments: [{ id: DEPARTMENT_ID, name: 'Fußball', roles: [], teams: [{ id: TEAM_ID, name: 'U13', roles: ['player'] }] }],
      }],
    } as SessionState

    const supabase = {
      from(table: string) {
        queries.push(table)
        const result = async () => {
          if (queryGate) await queryGate
          return queryError ? { data: null, error: queryError } : { data: tables[table], error: null }
        }
        const query = {
          select: () => query, in: () => query, eq: () => query, order: () => query,
          then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) => result().then(resolve, reject),
        }
        return query
      },
      storage: {
        from: () => ({
          download: async (path: string) => {
            downloads.push(path)
            return downloadError ? { data: null, error: downloadError } : { data: new Blob([path]), error: null }
          },
        }),
      },
    }
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useBrandRevision', () => ({ revision }))
    vi.stubGlobal('useSupabaseClient', () => supabase)
    vi.stubGlobal('useCookie', () => cookie)
    vi.stubGlobal('useHead', () => undefined)
    vi.stubGlobal('useState', (key: string, init: () => unknown) => {
      if (!states.has(key)) states.set(key, ref(init()))
      return states.get(key)
    })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
      removeItem: (key: string) => { storage.delete(key) },
    })
    vi.stubGlobal('document', {
      documentElement: { style: { setProperty: (name: string, value: string) => { rootStyle.set(name, value) }, removeProperty: (name: string) => { rootStyle.delete(name) } } },
    })
    vi.stubGlobal('caches', undefined)
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${downloads.at(-1)}`)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    component.stop()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mountBrands(scope: Ref<ActiveScope | null>) {
    return component.run(() => useBrands(session, scope))!
  }

  it('loads all brands once and switches groups without another request', async () => {
    const scope = ref<ActiveScope | null>(club)
    const { colors, ready } = mountBrands(scope)
    await ready
    expect(colors.value).toEqual(CLUB_COLORS)

    scope.value = team
    expect(colors.value).toEqual(TEAM_COLORS)
    await nextTick()

    expect(queries.sort()).toEqual(['brand_assets', 'department_brand_profiles', 'organization_brand_profiles', 'team_brand_profiles'])
  })

  it('does not load again when the layout is mounted anew', async () => {
    await mountBrands(ref(club)).ready
    await mountBrands(ref(club)).ready

    expect(queries).toHaveLength(4)
  })

  it('shows the remembered colours until the brands are there', async () => {
    cookie.value = OLD_COLORS
    const { colors, remembered, ready } = mountBrands(ref(club))

    expect(remembered).toBe(true)
    expect(colors.value).toEqual(OLD_COLORS)
    await ready
    expect(colors.value).toEqual(CLUB_COLORS)
  })

  it('writes the colours to the page together with the group change, not after the next head update', async () => {
    const scope = ref<ActiveScope | null>(club)
    await mountBrands(scope).ready
    await nextTick()
    expect(rootStyle.get('--brand')).toBe('#102030')

    scope.value = team
    await nextTick()
    expect(rootStyle.get('--brand')).toBe('#304050')
  })

  it('remembers the colours of the active group', async () => {
    const scope = ref<ActiveScope | null>(club)
    await mountBrands(scope).ready
    await nextTick()
    expect(cookie.value).toEqual(CLUB_COLORS)

    scope.value = team
    await nextTick()
    expect(cookie.value).toEqual(TEAM_COLORS)
  })

  it('ignores a manipulated cookie', () => {
    cookie.value = { primaryColor: 'red;x:y', accentColor: '#ffffff' }
    const { colors, remembered } = mountBrands(ref(club))

    expect(remembered).toBe(false)
    expect(colors.value).toEqual(DEFAULT_COLORS)
  })

  it('keeps the remembered colours when loading fails and tries again on the next change of group', async () => {
    cookie.value = OLD_COLORS
    queryError = new Error('offline')
    const scope = ref<ActiveScope | null>(club)
    const { colors, ready } = mountBrands(scope)
    await expect(ready).resolves.toBeUndefined()
    expect(colors.value).toEqual(OLD_COLORS)
    expect(cookie.value).toEqual(OLD_COLORS)

    queryError = null
    scope.value = team
    await vi.waitFor(() => expect(colors.value).toEqual(TEAM_COLORS))
  })

  it('keeps the old brand after a save until the new one is loaded', async () => {
    const { colors, ready } = mountBrands(ref(club))
    await ready
    const seen: string[] = []
    component.run(() => watch(colors, (value) => { seen.push(value.primaryColor) }, { flush: 'sync' }))
    tables.organization_brand_profiles = [{ ...(tables.organization_brand_profiles![0] as object), primary_color: '#00ff00' }]

    revision.value += 1
    await vi.waitFor(() => expect(colors.value.primaryColor).toBe('#00ff00'))

    expect(new Set(seen)).toEqual(new Set(['#00ff00']))
  })

  it('retries a failed reload after a save on the next change of group', async () => {
    const scope = ref<ActiveScope | null>(club)
    const { colors, ready } = mountBrands(scope)
    await ready
    tables.organization_brand_profiles = [{ ...(tables.organization_brand_profiles![0] as object), primary_color: '#00ff00' }]
    queryError = new Error('offline')
    revision.value += 1
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled())
    expect(colors.value).toEqual(CLUB_COLORS)

    queryError = null
    scope.value = team
    await nextTick()
    scope.value = club
    await vi.waitFor(() => expect(colors.value.primaryColor).toBe('#00ff00'))
  })

  it('does not hold up the app when the brands take too long', async () => {
    vi.useFakeTimers()
    try {
      queryGate = new Promise(() => undefined)
      const done = vi.fn()
      void mountBrands(ref(club)).ready.then(done)
      await vi.advanceTimersByTimeAsync(2900)
      expect(done).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)
      expect(done).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('loads the logo of the active group first and the others in advance', async () => {
    const { logoUrl, ready } = mountBrands(ref(team))
    await ready
    await vi.waitFor(() => expect(logoUrl.value).toBe(`blob:logos/${TEAM_LOGO_ID}.png`))
    await vi.waitFor(() => expect(downloads).toEqual([`logos/${TEAM_LOGO_ID}.png`, `logos/${CLUB_LOGO_ID}.png`]))
  })

  // Wer den Verein verwaltet, hat in den Mannschaften keine eigene Rolle, sieht ihre Logos aber unter Abteilungen.
  it('also loads the logo of a team without an own role', async () => {
    session.value!.scopes[0]!.departments[0]!.teams[0]!.roles = [] as never
    await mountBrands(ref(club)).ready
    await vi.waitFor(() => expect(downloads).toContain(`logos/${TEAM_LOGO_ID}.png`))
  })

  it('asks for the remembered logo before the brands are loaded', async () => {
    storage.set('vf-brand-logo', 'logos/remembered.png')
    queryError = new Error('offline')
    const { logoUrl } = mountBrands(ref(club))

    await vi.waitFor(() => expect(logoUrl.value).toBe('blob:logos/remembered.png'))
  })

  it('distinguishes a missing or broken logo from one still loading', async () => {
    downloadError = new Error('gone')
    const { logoUrl, ready } = mountBrands(ref(club))
    await ready
    expect(logoUrl.value).toBeUndefined()
    await vi.waitFor(() => expect(logoUrl.value).toBe(''))

    tables.brand_assets = []
    revision.value += 1
    await vi.waitFor(() => expect(logoUrl.value).toBe(''))
  })

  it('forgets colours, rows and logos on sign-out', async () => {
    const { logoUrl, ready } = mountBrands(ref(club))
    await ready
    await vi.waitFor(() => expect(logoUrl.value).toBeTruthy())
    const deleteCache = vi.fn(async () => true)
    vi.stubGlobal('caches', { delete: deleteCache })

    await forgetBrands()
    await nextTick()

    expect(cookie.value).toBeNull()
    expect(storage.size).toBe(0)
    expect(states.get('vf-brands')?.value).toBeNull()
    expect(states.get('vf-brand-logos')?.value).toEqual({})
    expect(URL.revokeObjectURL).toHaveBeenCalled()
    expect(deleteCache).toHaveBeenCalledWith('vf-logos')
  })
})
