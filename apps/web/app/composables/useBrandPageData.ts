import type { ComputedRef } from 'vue'
import type { ActiveScopeLevel } from './useActiveScope'
import type { BrandAssetRow, BrandLevelOverride, BrandOrganizationState } from './useBrandAssets'
import type { useBrandOverrides } from './useBrandOverrides'
import { ApiRequestError } from '../utils/apiClient'
import { BrandPageRowsSchema } from '../utils/brandPageRows'
import { brandBody, hasOwnBrand, keepEdits, lockedBelow } from '../utils/brandPage'

const DEFAULT_BRAND: BrandOrganizationState = {
  primaryColor: '#163a2c',
  accentColor: '#caff4a',
  backgroundColor: '#f6f4ec',
  textColor: '#122820',
  onPrimaryColor: '#ffffff',
  displayFontKey: 'manrope',
  bodyFontKey: 'dm_sans',
  displayFontAssetId: null,
  bodyFontAssetId: null,
  logoAssetId: null,
  websiteUrl: null,
  allowDepartmentOverrides: true,
  lockedFields: [],
}

interface BrandForm {
  org: BrandOrganizationState
  departments: Record<string, BrandLevelOverride>
  teams: Record<string, BrandLevelOverride>
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Neu geladene Profile, in denen die ungespeicherten Aenderungen des Entwurfs stehen bleiben.
function keepProfileEdits(
  saved: Record<string, BrandLevelOverride>,
  draft: Record<string, BrandLevelOverride>,
  fresh: Record<string, BrandLevelOverride>,
  blank: () => BrandLevelOverride,
) {
  const result = { ...fresh }
  for (const [id, value] of Object.entries(draft)) {
    const before = saved[id] ?? blank()
    if (!same(value, before)) result[id] = keepEdits(before, value, fresh[id] ?? blank())
  }
  return result
}

/**
 * Laden und Speichern der Markenseite: Vereinsmarke, Abteilungs-/Mannschaftsprofile und die
 * Asset-Bibliothek kommen in einem Lauf aus Supabase, gespeichert wird ueber die API fuer die
 * aktive Ebene. Formularzustand (org, Overrides) gehoert hierher, weil jedes Laden ihn ersetzt.
 */
export function useBrandPageData({
  api,
  supabase,
  organizationId,
  activeLevel,
  activeDepartmentId,
  activeTeamId,
  overrides,
  onAssetsLoaded,
}: {
  api: ReturnType<typeof useApiClient>
  supabase: ReturnType<typeof useSupabaseClient>
  organizationId: ComputedRef<string | null>
  activeLevel: ComputedRef<ActiveScopeLevel>
  activeDepartmentId: ComputedRef<string | null>
  activeTeamId: ComputedRef<string | null>
  overrides: ReturnType<typeof useBrandOverrides>
  // Die Asset-Liste gehoert useBrandAssets, das seinerseits erst mit org und loadAll entsteht.
  onAssetsLoaded: (assets: BrandAssetRow[]) => void
}) {
  const { refreshBrandRevision } = useBrandRevision()
  const { departmentOverrides, teamOverrides, readOverride, readTeamOverride, overrideFor, teamOverrideFor } = overrides

  const loading = ref(true)
  const loadError = ref(false)
  const saving = ref(false)
  const errorMessage = ref('')
  const loadRuns = useLatestRequest()

  // Die Analyse darf erst nach dem Speichern starten. Diese Momentaufnahme trennt eine gerade
  // bearbeitete Eingabe klar von der URL, die die API tatsächlich aus dem Markenprofil liest.
  const savedBrandWebsiteUrls = ref<Record<string, string | null>>({})

  const org = reactive<BrandOrganizationState>(copy(DEFAULT_BRAND))

  // Zuletzt geladener Stand je Verein; im Formular liegt der Entwurf darueber. Wer den Verein
  // wechselt, findet seine ungespeicherten Aenderungen beim Zurueckwechseln wieder.
  const saved = ref<BrandForm>({ org: copy(DEFAULT_BRAND), departments: {}, teams: {} })
  const parked = new Map<string, { saved: BrandForm; draft: BrandForm }>()
  let loadedFor: string | null = null

  const draft = (): BrandForm => copy({ org, departments: departmentOverrides.value, teams: teamOverrides.value })
  const blankDepartment = (): BrandLevelOverride => copy(readOverride(''))
  const blankTeam = (): BrandLevelOverride => copy(readTeamOverride(''))

  const activeDepartment = computed(() =>
    activeDepartmentId.value ? readOverride(activeDepartmentId.value) : null)

  // Sperren wirken nur nach unten (siehe packages/domain/src/brand.ts, resolveBrand).
  const lockedForActiveLevel = computed(() => lockedBelow(activeLevel.value, org, activeDepartment.value))
  const overridesAllowed = computed(() => activeLevel.value === 'organization'
    || (org.allowDepartmentOverrides
      && (activeLevel.value === 'department' || (activeDepartment.value?.allowTeamOverrides ?? true))))
  const logoLocked = computed(() => !overridesAllowed.value || lockedForActiveLevel.value.has('logoAssetId'))

  const dirty = computed(() => {
    if (activeLevel.value === 'organization') return !same(org, saved.value.org)
    if (activeLevel.value === 'department') {
      const id = activeDepartmentId.value
      return Boolean(id) && !same(readOverride(id!), saved.value.departments[id!] ?? blankDepartment())
    }
    const id = activeTeamId.value
    return Boolean(id) && !same(readTeamOverride(id!), saved.value.teams[id!] ?? blankTeam())
  })

  const changed = (form: BrandForm, base: BrandForm) =>
    !same(form.org, base.org)
    || Object.entries(form.departments).some(([id, value]) => !same(value, base.departments[id] ?? blankDepartment()))
    || Object.entries(form.teams).some(([id, value]) => !same(value, base.teams[id] ?? blankTeam()))

  /** Gibt es irgendwo, auch in einer anderen Gruppe, etwas Ungespeichertes? */
  const hasUnsaved = () => changed(draft(), saved.value)
    || [...parked].some(([id, form]) => id !== loadedFor && changed(form.draft, form.saved))

  function discard() {
    if (activeLevel.value === 'organization') Object.assign(org, copy(saved.value.org))
    else if (activeLevel.value === 'department' && activeDepartmentId.value)
      departmentOverrides.value[activeDepartmentId.value] = copy(saved.value.departments[activeDepartmentId.value] ?? blankDepartment())
    else if (activeTeamId.value)
      teamOverrides.value[activeTeamId.value] = copy(saved.value.teams[activeTeamId.value] ?? blankTeam())
  }

  // Gruppe und Werte, wie sie beim Absenden waren: waehrend des Speicherns kann jemand die
  // Gruppe wechseln oder weiterarbeiten.
  type Target =
    | { level: 'organization'; value: BrandOrganizationState }
    | { level: 'department' | 'team'; id: string; value: BrandLevelOverride }

  function activeTarget(): Target | null {
    if (activeLevel.value === 'organization') return { level: 'organization', value: copy(org) }
    const level = activeLevel.value
    const id = level === 'team' ? activeTeamId.value : activeDepartmentId.value
    if (!id) return null
    return { level, id, value: copy(level === 'team' ? teamOverrideFor(id) : overrideFor(id)) }
  }

  // Das Gesendete gilt als gespeichert, damit das Neuladen nur behaelt, was danach geaendert wurde.
  function commit(target: Target) {
    if (target.level === 'organization') saved.value.org = target.value
    else saved.value[target.level === 'team' ? 'teams' : 'departments'][target.id] = target.value
  }

  const hasSavedBrand = computed(() => {
    if (activeLevel.value === 'team') return hasOwnBrand(saved.value.teams[activeTeamId.value ?? ''] ?? null)
    return hasOwnBrand(saved.value.departments[activeDepartmentId.value ?? ''] ?? null)
  })

  // Ein geloeschtes Bild oder eine geloeschte Schrift darf nicht im Entwurf haengen bleiben.
  function forgetMissingAssets(existing: ReadonlySet<string>) {
    for (const profile of [org, ...Object.values(departmentOverrides.value), ...Object.values(teamOverrides.value)])
      for (const field of ['logoAssetId', 'displayFontAssetId', 'bodyFontAssetId'] as const)
        if (profile[field] && !existing.has(profile[field]!)) profile[field] = null
  }

  // Die Formularfelder schreiben direkt in den Eintrag der aktiven Gruppe, und ein computed darf
  // ihn nicht nachtraeglich anlegen.
  function ensureActiveProfile() {
    if (activeDepartmentId.value) overrideFor(activeDepartmentId.value)
    if (activeTeamId.value) teamOverrideFor(activeTeamId.value)
  }

  async function loadAll() {
    const isLatest = loadRuns.begin()
    if (!organizationId.value) {
      loading.value = false
      return
    }
    loading.value = true
    loadError.value = false
    try {
      const [
        brandResult,
        departmentsResult,
        teamsResult,
        departmentProfilesResult,
        teamProfilesResult,
        assetsResult,
      ] = await Promise.all([
        supabase
          .from('organization_brand_profiles')
          .select(
            'primary_color, accent_color, background_color, text_color, on_primary_color, display_font_key, body_font_key, display_font_asset_id, body_font_asset_id, logo_asset_id, website_url, allow_department_overrides, locked_fields',
          )
          .eq('organization_id', organizationId.value)
          .maybeSingle(),
        supabase
          .from('departments')
          .select('id, name')
          .eq('organization_id', organizationId.value)
          .is('archived_at', null)
          .order('name'),
        supabase
          .from('teams')
          .select('id, name, department_id')
          .eq('organization_id', organizationId.value)
          .is('archived_at', null)
          .order('name'),
        supabase
          .from('department_brand_profiles')
          .select(
            'department_id, primary_color, accent_color, logo_asset_id, website_url, display_font_asset_id, body_font_asset_id, allow_team_overrides, locked_fields',
          )
          .eq('organization_id', organizationId.value),
        supabase
          .from('team_brand_profiles')
          .select(
            'team_id, primary_color, accent_color, logo_asset_id, display_font_asset_id, body_font_asset_id',
          )
          .eq('organization_id', organizationId.value),
        supabase
          .from('brand_assets')
          .select(
            'id, department_id, team_id, kind, object_path, status, font_family, font_weight, font_style, license_holder, created_at',
          )
          .eq('organization_id', organizationId.value)
          .order('created_at', { ascending: false }),
      ])
      if (
        brandResult.error ||
        departmentsResult.error ||
        teamsResult.error ||
        departmentProfilesResult.error ||
        teamProfilesResult.error ||
        assetsResult.error
      ) {
        if (!isLatest()) return
        loadError.value = true
        return
      }
      if (!isLatest()) return
      const rows = BrandPageRowsSchema.safeParse({
        brand: brandResult.data,
        departments: departmentsResult.data,
        teams: teamsResult.data,
        departmentProfiles: departmentProfilesResult.data,
        teamProfiles: teamProfilesResult.data,
        assets: assetsResult.data,
      })
      if (!rows.success) {
        loadError.value = true
        return
      }
      const row = rows.data.brand
      const fresh: BrandForm = {
        org: row ? {
          primaryColor: row.primary_color,
          accentColor: row.accent_color,
          backgroundColor: row.background_color,
          textColor: row.text_color,
          onPrimaryColor: row.on_primary_color,
          displayFontKey: row.display_font_key,
          bodyFontKey: row.body_font_key,
          displayFontAssetId: row.display_font_asset_id,
          bodyFontAssetId: row.body_font_asset_id,
          logoAssetId: row.logo_asset_id,
          websiteUrl: row.website_url,
          allowDepartmentOverrides: row.allow_department_overrides,
          lockedFields: row.locked_fields,
        } : copy(DEFAULT_BRAND),
        departments: {},
        teams: {},
      }
      const savedUrls: Record<string, string | null> = {
        [`organization:${organizationId.value}`]: row?.website_url ?? null,
      }
      for (const row of rows.data.departmentProfiles) {
        savedUrls[`department:${row.department_id}`] = row.website_url
        fresh.departments[row.department_id] = {
          primaryColor: row.primary_color,
          accentColor: row.accent_color,
          logoAssetId: row.logo_asset_id,
          websiteUrl: row.website_url,
          displayFontAssetId: row.display_font_asset_id,
          bodyFontAssetId: row.body_font_asset_id,
          displayFontKey: null,
          bodyFontKey: null,
          allowTeamOverrides: row.allow_team_overrides,
          lockedFields: row.locked_fields,
        }
      }
      for (const row of rows.data.teamProfiles) {
        fresh.teams[row.team_id] = {
          primaryColor: row.primary_color,
          accentColor: row.accent_color,
          logoAssetId: row.logo_asset_id,
          displayFontAssetId: row.display_font_asset_id,
          bodyFontAssetId: row.body_font_asset_id,
          displayFontKey: null,
          bodyFontKey: null,
        }
      }
      savedBrandWebsiteUrls.value = savedUrls
      if (loadedFor) parked.set(loadedFor, { saved: saved.value, draft: draft() })
      const previous = parked.get(organizationId.value)
      loadedFor = organizationId.value
      saved.value = copy(fresh)
      Object.assign(org, keepEdits(previous?.saved.org, previous?.draft.org, fresh.org))
      departmentOverrides.value = previous
        ? keepProfileEdits(previous.saved.departments, previous.draft.departments, fresh.departments, blankDepartment)
        : fresh.departments
      teamOverrides.value = previous
        ? keepProfileEdits(previous.saved.teams, previous.draft.teams, fresh.teams, blankTeam)
        : fresh.teams
      forgetMissingAssets(new Set(rows.data.assets.filter((asset) => asset.status !== 'deleted').map((asset) => asset.id)))
      onAssetsLoaded(rows.data.assets.map((row) => ({
        id: row.id,
        departmentId: row.department_id,
        teamId: row.team_id,
        kind: row.kind,
        objectPath: row.object_path,
        status: row.status,
        fontFamily: row.font_family,
        fontWeight: row.font_weight,
        fontStyle: row.font_style,
        licenseHolder: row.license_holder,
        createdAt: row.created_at,
      })))
      ensureActiveProfile()
    } finally {
      if (isLatest()) loading.value = false
    }
  }

  const putOrganization = (value: BrandOrganizationState) =>
    api.request(`/v1/organizations/${organizationId.value}/brand`, {
      method: 'PUT',
      body: {
        primaryColor: value.primaryColor,
        accentColor: value.accentColor,
        displayFontKey: value.displayFontKey,
        bodyFontKey: value.bodyFontKey,
        displayFontAssetId: value.displayFontAssetId,
        bodyFontAssetId: value.bodyFontAssetId,
        logoAssetId: value.logoAssetId,
        websiteUrl: value.websiteUrl,
        allowDepartmentOverrides: value.allowDepartmentOverrides,
        lockedFields: value.lockedFields,
      },
    })

  async function saveOrganization(value: BrandOrganizationState) {
    await putOrganization(value)
    await completeBrandingStep()
  }

  // Wer die Marke hier speichert, hat sie festgelegt, wie im Einrichtungsassistenten auch ohne Logo.
  async function completeBrandingStep() {
    if (!organizationId.value || !useCan('organization.manage', { organizationId: organizationId.value })) return
    try {
      await api.request('/v1/onboarding/steps/branding/complete', { method: 'POST', body: { organizationId: organizationId.value } })
    } catch {
      // Die Marke ist gespeichert; die Aufgabe bleibt bis zum naechsten Speichern stehen.
    }
  }

  const putProfile = (level: 'department' | 'team', id: string, value: BrandLevelOverride, locked: ReadonlySet<string>) =>
    api.request(`/v1/${level}s/${id}/brand`, { method: 'PUT', body: brandBody(level, value, locked) })

  // Fuehrt einen Speichervorgang aus und laedt danach den gueltigen Stand.
  async function write(action: () => Promise<void>) {
    // Bis ein Laden gelingt, stehen im Formular noch die Werte des vorigen Bereichs.
    if (!organizationId.value || loading.value || loadError.value) return false
    saving.value = true
    errorMessage.value = ''
    try {
      await action()
      await loadAll()
      refreshBrandRevision()
      return true
    } catch (error) {
      errorMessage.value =
        error instanceof ApiRequestError && error.code === 'invalid_logo' && error.data.message
          ? `Logo konnte nicht gespeichert werden: ${error.data.message}`
          : 'Die Marke konnte nicht gespeichert werden. Bitte erneut versuchen.'
      return false
    } finally {
      saving.value = false
    }
  }

  const save = () => write(async () => {
    const target = activeTarget()
    if (!target) return
    if (target.level === 'organization') await saveOrganization(target.value)
    else await putProfile(target.level, target.id, target.value, lockedForActiveLevel.value)
    commit(target)
  })

  /** Die eigene Marke der Gruppe verwerfen: sie sieht wieder aus wie die Ebene darueber. */
  const reset = () => write(async () => {
    const current = activeTarget()
    if (!current || current.level === 'organization') return
    const { level, id, value } = current
    const base = level === 'team' ? blankTeam() : blankDepartment()
    // Der Schalter fuer Mannschaften gehoert nicht zur Marke: gesendet wird sein gespeicherter Stand,
    // ein ungespeicherter bleibt im Entwurf.
    const stored = (level === 'team' ? undefined : saved.value.departments[id]) ?? base
    const empty = { ...base, allowTeamOverrides: stored.allowTeamOverrides, lockedFields: stored.lockedFields }
    // Auch gesperrte Felder ausdruecklich leeren: die API nimmt null immer an.
    await putProfile(level, id, empty, new Set())
    ;(level === 'team' ? teamOverrides : departmentOverrides).value[id] = { ...copy(empty), allowTeamOverrides: value.allowTeamOverrides }
    commit({ level, id, value: empty })
  })

  /** Nur die Homepage-Adresse speichern: die Erkennung liest sie vom Server. */
  const saveWebsite = () => write(async () => {
    const target = activeTarget()
    if (!target || target.level === 'team') return
    const websiteUrl = target.value.websiteUrl ?? null
    if (target.level === 'organization') {
      const value = { ...saved.value.org, websiteUrl }
      await putOrganization(value)
      commit({ level: 'organization', value })
    } else {
      await api.request(`/v1/departments/${target.id}/brand`, { method: 'PUT', body: { websiteUrl } })
      commit({ level: 'department', id: target.id, value: { ...(saved.value.departments[target.id] ?? blankDepartment()), websiteUrl } })
    }
  })

  return {
    org, saved, loading, loadError, saving, errorMessage, savedBrandWebsiteUrls, lockedForActiveLevel,
    overridesAllowed, logoLocked, dirty, hasSavedBrand, hasUnsaved, discard, ensureActiveProfile, loadAll, save, saveWebsite, reset,
  }
}
