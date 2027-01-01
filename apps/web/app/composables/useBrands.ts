import type { Ref } from 'vue'
import { deviceStorage } from '../utils/deviceStorage'
import { parseGroupBrands, resolveGroupBrand, type GroupBrand, type GroupBrands } from '../utils/groupBrands'
import { clearLogoCache, loadLogo } from '../utils/logoCache'
import { brandVariables, parseBrandColors, type BrandColors } from '../utils/sidebarBrand'
import { useDeviceState } from './useDeviceState'
import { toScopeSelection, type ActiveScope } from './useScope'
import type { SessionState } from './useSession'

// Laenger haelt die Marke die App beim ersten Besuch nicht auf.
const MAX_WAIT_MS = 3000
const LOGO_PATH_KEY = 'vf-brand-logo'
// Produktfarben, gleich den Standardwerten in main.css.
const DEFAULT_BRAND: GroupBrand = { primaryColor: '#163a2c', accentColor: '#caff4a', logoPath: null }

function useBrandRows() {
  return useState<GroupBrands | null>('vf-brands', () => null)
}

// Objekt-Adresse je Logo-Pfad; '' steht fuer eine Datei, die sich nicht laden liess.
function useLogoUrls() {
  return useState<Record<string, string>>('vf-brand-logos', () => ({}))
}

// Nur die zwei Farben der letzten Gruppe, damit schon das erste Bild vom Server stimmt.
function useBrandCookie() {
  return useDeviceState<BrandColors>('vf-brand', { sameSite: 'lax', maxAge: 400 * 24 * 60 * 60 })
}

function reportFailure(message: string, error: unknown) {
  console.error(message, error instanceof Error ? error.name : (error as { code?: string } | null)?.code)
}

/** Logo-Adresse einer Gruppe aus dem, was useBrands() geladen hat; undefined, solange es laedt. */
export function useGroupLogo() {
  const rows = useBrandRows()
  const logoUrls = useLogoUrls()
  return (scope: ActiveScope): string | undefined => {
    const brand = resolveGroupBrand(rows.value, scope)
    if (!brand) return undefined
    return brand.logoPath ? logoUrls.value[brand.logoPath] : ''
  }
}

/** Farben einer Gruppe. Solange die Marken laden oder wenn sie fehlen, gelten die zuletzt gezeigten. */
export function useGroupColors() {
  const rows = useBrandRows()
  const remembered = parseBrandColors(useBrandCookie().value) ?? DEFAULT_BRAND
  return (scope: ActiveScope): BrandColors => resolveGroupBrand(rows.value, scope) ?? remembered
}

async function fetchBrands(organizationIds: readonly string[]): Promise<GroupBrands> {
  const supabase = useSupabaseClient()
  const [organizations, departments, teams, logos] = await Promise.all([
    supabase
      .from('organization_brand_profiles')
      .select('organization_id, primary_color, accent_color, logo_asset_id, allow_department_overrides, locked_fields')
      .in('organization_id', organizationIds),
    supabase
      .from('department_brand_profiles')
      .select('department_id, primary_color, accent_color, logo_asset_id, allow_team_overrides, locked_fields')
      .in('organization_id', organizationIds),
    supabase
      .from('team_brand_profiles')
      .select('team_id, primary_color, accent_color, logo_asset_id')
      .in('organization_id', organizationIds),
    supabase
      .from('brand_assets')
      .select('id, organization_id, department_id, team_id, kind, object_path, status')
      .in('organization_id', organizationIds)
      .eq('status', 'ready')
      .in('kind', ['logo_primary', 'logo_light', 'logo_dark', 'logo_mark'])
      .order('created_at', { ascending: false }),
  ])
  const failed = [organizations, departments, teams, logos].find((result) => result.error)
  if (failed) throw failed.error
  return parseGroupBrands(organizationIds, {
    organizations: organizations.data ?? [],
    departments: departments.data ?? [],
    teams: teams.data ?? [],
    logos: logos.data ?? [],
  })
}

async function downloadLogo(objectPath: string): Promise<Blob> {
  const { data, error } = await useSupabaseClient().storage.from('brand-assets').download(objectPath)
  if (error) throw error
  return data
}

/**
 * Marke der gewaehlten Gruppe fuer die Shell. Die Marken aller eigenen Vereine werden einmal je
 * Sitzung geladen, ein Gruppenwechsel braucht deshalb kein Netz. Solange nichts geladen ist, gilt
 * die zuletzt gezeigte Marke -- nie zwischendurch die Standardfarbe.
 */
export function useBrands(session: Ref<SessionState | null>, scope: Ref<ActiveScope | null>) {
  const rows = useBrandRows()
  const logoUrls = useLogoUrls()
  const cookie = useBrandCookie()
  const { revision } = useBrandRevision()

  const rememberedColors = parseBrandColors(cookie.value)
  const initialBrand: GroupBrand = {
    ...(rememberedColors ?? DEFAULT_BRAND),
    logoPath: import.meta.server ? null : deviceStorage().getItem(LOGO_PATH_KEY),
  }
  const loadedBrand = computed(() => resolveGroupBrand(rows.value, scope.value))
  const brand = computed<GroupBrand>((previous) => loadedBrand.value ?? previous ?? initialBrand)
  const colors = computed<BrandColors>(() => ({
    primaryColor: brand.value.primaryColor,
    accentColor: brand.value.accentColor,
  }))
  // undefined: laedt noch, '': kein Logo oder nicht ladbar.
  const logoUrl = computed(() => (brand.value.logoPath ? logoUrls.value[brand.value.logoPath] : ''))
  const activeLogoUrl = computed(() => {
    const logoPath = loadedBrand.value?.logoPath
    return logoPath ? logoUrls.value[logoPath] || undefined : undefined
  })

  // Der Head liefert die Variablen vom Server und raeumt sie beim Verlassen der Shell ab. Im Browser
  // schreibt er aber erst nach dem Rendern -- ein paar Bilder lang stuende sonst die alte Farbe da.
  const variables = computed(() => brandVariables(colors.value))
  useHead({
    htmlAttrs: { style: variables },
    link: [{ rel: 'icon', href: computed(() => activeLogoUrl.value ?? '/favicon.svg') }],
  })
  if (!import.meta.server) {
    watch(variables, (values) => {
      for (const [name, value] of Object.entries(values)) document.documentElement.style.setProperty(name, value)
    }, { immediate: true })
  }

  const pendingLogos = new Set<string>()
  async function showLogo(objectPath: string | null) {
    if (import.meta.server || !objectPath || logoUrls.value[objectPath] || pendingLogos.has(objectPath)) return
    pendingLogos.add(objectPath)
    let url = ''
    try {
      url = URL.createObjectURL(await loadLogo(objectPath, downloadLogo))
    } catch (error) {
      reportFailure('Logo konnte nicht geladen werden', error)
    }
    logoUrls.value = { ...logoUrls.value, [objectPath]: url }
    pendingLogos.delete(objectPath)
  }

  // Die Logos der uebrigen Gruppen im Leerlauf, damit auch der erste Wechsel sofort stimmt.
  function preloadLogos() {
    const groups = (session.value?.scopes ?? []).flatMap(({ organizationId, departments }) => [
      { organizationId, departmentId: null, teamId: null },
      ...departments.flatMap((department) => [
        { organizationId, departmentId: department.id, teamId: null },
        ...department.teams.map((team) => ({ organizationId, departmentId: department.id, teamId: team.id })),
      ]),
    ])
    const load = async () => {
      for (const group of groups) await showLogo(resolveGroupBrand(rows.value, group)?.logoPath ?? null)
    }
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => { void load() })
    else setTimeout(() => { void load() })
  }

  const loadedFor = useState<string | null>('vf-brands-loaded-for', () => null)
  let loading = false
  const loadKey = () => [revision.value, ...(session.value?.scopes ?? []).map((item) => item.organizationId)].join()
  const { reload, ready: loaded } = useScopedLoad(
    loadKey,
    async (key, isLatest) => {
      const organizationIds = (session.value?.scopes ?? []).map((item) => item.organizationId)
      if (import.meta.server || organizationIds.length === 0 || loadedFor.value === key) return
      loading = true
      try {
        const fetched = await fetchBrands(organizationIds)
        if (!isLatest()) return
        rows.value = fetched
        loadedFor.value = key
        preloadLogos()
      } catch (error) {
        reportFailure('Marke konnte nicht geladen werden', error)
      } finally {
        if (isLatest()) loading = false
      }
    },
  )
  // Nach einem Fehlschlag braucht es keinen Neustart der App: der naechste Wechsel versucht es erneut.
  watch(() => `${scope.value?.organizationId}:${toScopeSelection(scope.value)}`, () => {
    if (loadedFor.value !== loadKey() && !loading) void reload()
  })

  watch(loadedBrand, (value) => {
    if (!value) return
    cookie.value = { primaryColor: value.primaryColor, accentColor: value.accentColor }
    if (value.logoPath) deviceStorage().setItem(LOGO_PATH_KEY, value.logoPath)
    else deviceStorage().removeItem(LOGO_PATH_KEY)
  }, { immediate: true })
  watch(() => brand.value.logoPath, (objectPath) => { void showLogo(objectPath) }, { immediate: true })

  const ready = import.meta.server
    ? loaded
    : Promise.race([loaded, new Promise<void>((resolve) => { setTimeout(resolve, MAX_WAIT_MS) })])

  return { colors, logoUrl, remembered: rememberedColors !== null, ready }
}

/** Beim Abmelden: nichts von der Marke bleibt auf einem geteilten Geraet zurueck. */
export async function forgetBrands() {
  const logoUrls = useLogoUrls()
  useBrandCookie().value = null
  useBrandRows().value = null
  useState<string | null>('vf-brands-loaded-for', () => null).value = null
  deviceStorage().removeItem(LOGO_PATH_KEY)
  for (const url of Object.values(logoUrls.value)) if (url) URL.revokeObjectURL(url)
  logoUrls.value = {}
  await clearLogoCache()
}
