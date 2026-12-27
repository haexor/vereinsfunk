<script setup lang="ts">
import { curatedFontPairings, resolveBrand, type CuratedFontPairing } from '@vereinsfunk/domain'
import { BrandAssetSchema, type BrandWebsiteAnalysisResult } from '@vereinsfunk/contracts'
import { useBrandAssets } from '../composables/useBrandAssets'
import { useBrandOverrides } from '../composables/useBrandOverrides'
import { useBrandPageData } from '../composables/useBrandPageData'
import { useBrandWebsiteAnalysis } from '../composables/useBrandWebsiteAnalysis'
import { brandAnalysisFailureMessage } from '../utils/brandAnalysisFailure'
import { confirmAction } from '../utils/confirmAction'

type ColorField = 'primaryColor' | 'accentColor'

const api = useApiClient()
const { organizationId, departmentId: activeDepartmentId, teamId: activeTeamId, level: activeLevel, organization } = await useActiveScope()
const supabase = useSupabaseClient()

const overrides = useBrandOverrides()
const { readOverride, readTeamOverride, overrideFor, teamOverrideFor } = overrides
const {
  org, loading, loadError, saving, errorMessage, savedBrandWebsiteUrls, lockedForActiveLevel, overridesAllowed,
  logoLocked, dirty, hasSavedBrand, hasUnsaved, discard, ensureActiveProfile, loadAll, save, saveWebsite, reset,
} = useBrandPageData({
  api,
  supabase,
  organizationId,
  activeLevel,
  activeDepartmentId,
  activeTeamId,
  overrides,
  onAssetsLoaded: (loaded) => { assets.value = loaded },
})

const activeDepartmentOverride = computed(() =>
  activeDepartmentId.value ? readOverride(activeDepartmentId.value) : null)
const activeTeamOverride = computed(() =>
  activeTeamId.value ? readTeamOverride(activeTeamId.value) : null)
const activeOverride = computed(() =>
  activeLevel.value === 'team' ? activeTeamOverride.value : activeLevel.value === 'department' ? activeDepartmentOverride.value : null)

const resolved = computed(() => {
  const department = activeLevel.value === 'organization' ? null : activeDepartmentOverride.value
  return resolveBrand(
    { ...org },
    department && {
      ...department,
      allowTeamOverrides: department.allowTeamOverrides ?? true,
      lockedFields: department.lockedFields ?? [],
    },
    activeLevel.value === 'team' ? activeTeamOverride.value : null,
  )
})

const {
  assets, assetSignedUrls, selectableLogoAssets, selectableFontAssets, pendingLicenseAssets, ownLogoAssets,
  uploadingAsset, uploadError, confirmingLicense, assetOrigin, deletingAsset, deleteAssetError, deleteAsset,
  activeFontAssetId, toggleFontAsset, activeLogoAssetId, toggleLogoAsset, uploadAsset, uploadLogo,
  licenseDraftFor, confirmLicense,
} = useBrandAssets({
  api,
  supabase,
  organizationId,
  org,
  activeLevel,
  activeDepartmentId,
  activeTeamId,
  activeDepartmentOverride,
  activeTeamOverride,
  reload: loadAll,
  logoLocked,
  save: async () => { await save() },
})

// Namen der Gruppe und der Ebene darueber fuer Ueberschriften und Vorschau.
const department = computed(() => organization.value?.departments.find((item) => item.id === activeDepartmentId.value))
const groupName = computed(() => {
  if (activeLevel.value === 'team') return department.value?.teams.find((item) => item.id === activeTeamId.value)?.name ?? ''
  return (activeLevel.value === 'department' ? department.value?.name : organization.value?.organizationName) ?? ''
})
const parentName = computed(() => {
  if (activeLevel.value === 'organization') return ''
  return (activeLevel.value === 'team' ? department.value?.name : organization.value?.organizationName) ?? ''
})
const groupKey = computed(() => `${organizationId.value}:${activeDepartmentId.value}:${activeTeamId.value}`)

// Eine Gruppe ohne eigene Marke zeigt keine Formulare, bis jemand eine festlegt.
const openedGroups = ref(new Set<string>())
const showsEditor = computed(() => activeLevel.value === 'organization'
  || (overridesAllowed.value && (openedGroups.value.has(groupKey.value) || hasSavedBrand.value)))
function openEditor() {
  openedGroups.value = new Set([...openedGroups.value, groupKey.value])
}

async function dropOwnBrand() {
  if (!(await confirmAction({ title: `Wieder wie ${parentName.value} aussehen?`, description: 'Logo, Farben und Schrift dieser Gruppe werden nicht mehr verwendet.', action: 'Zurücksetzen' }))) return
  if (await reset()) openedGroups.value = new Set([...openedGroups.value].filter((key) => key !== groupKey.value))
}

function changeColor(field: ColorField, value: string | null) {
  if (activeLevel.value === 'organization') { if (value) org[field] = value }
  else if (activeLevel.value === 'department' && activeDepartmentId.value) overrideFor(activeDepartmentId.value)[field] = value
  else if (activeTeamId.value) teamOverrideFor(activeTeamId.value)[field] = value
}
const ownColors = computed(() => ({
  primaryColor: activeLevel.value === 'organization' || Boolean(activeOverride.value?.primaryColor),
  accentColor: activeLevel.value === 'organization' || Boolean(activeOverride.value?.accentColor),
}))

function selectFontPairing(pairing: CuratedFontPairing) {
  org.displayFontKey = pairing.displayFontKey
  org.bodyFontKey = pairing.bodyFontKey
}

async function removeLogo(assetId: string) {
  if (!(await confirmAction({ title: 'Logo entfernen?', action: 'Entfernen' }))) return
  await deleteAsset(assetId)
}

const logoUrl = computed(() => assetSignedUrls.value[resolved.value.logoAssetId ?? ''] ?? '')
// Schriftdateien werden sonst nicht signiert; die Vorschau braucht die gewaehlte.
const fontUrl = ref('')
watch(() => resolved.value.displayFontAssetId, async (assetId) => {
  fontUrl.value = ''
  const asset = assets.value.find((item) => item.id === assetId && item.status === 'ready')
  if (!asset || import.meta.server) return
  const signed = await supabase.storage.from('brand-assets').createSignedUrl(asset.objectPath, 600)
  if (resolved.value.displayFontAssetId === assetId) fontUrl.value = signed.data?.signedUrl ?? ''
}, { immediate: true })

// Die Homepage ist eine eigene, dauerhafte Markeneinstellung. Die Erkennung erhaelt keine Adresse aus
// dem Browser, sondern startet mit der serverseitig gespeicherten.
const hasHomepage = computed(() => activeLevel.value === 'organization' || activeLevel.value === 'department')
const websiteUrl = computed({
  get: () => (activeLevel.value === 'organization' ? org.websiteUrl : activeDepartmentOverride.value?.websiteUrl) ?? '',
  set: (value) => {
    if (activeLevel.value === 'organization') org.websiteUrl = value || null
    else if (activeDepartmentId.value) overrideFor(activeDepartmentId.value).websiteUrl = value || null
  },
})
const websiteAnalysisScope = computed(() => {
  if (!organizationId.value || !hasHomepage.value) return null
  return { organizationId: organizationId.value, departmentId: activeLevel.value === 'department' ? activeDepartmentId.value : null }
})
const {
  status: analysisStatus,
  result: analysisResult,
  errorReason: analysisErrorReason,
  startError: analysisStartError,
  starting: analysisStarting,
  startAnalysis,
  scopeKey: analysisScopeKey,
} = useBrandWebsiteAnalysis({ api, scope: websiteAnalysisScope })

const suggestionDone = ref(false)
watch(analysisScopeKey, () => { suggestionDone.value = false; suggestionError.value = '' })
const found = computed(() =>
  analysisStatus.value === 'succeeded' && !suggestionDone.value ? analysisResult.value : null)
const takingSuggestion = ref(false)
const suggestionError = ref('')
const homepageError = computed(() => suggestionError.value || analysisStartError.value
  || (analysisStatus.value === 'failed' ? brandAnalysisFailureMessage(analysisErrorReason.value) : ''))
const detectedFontNotice = computed(() => {
  const detected = analysisResult.value?.detectedFontFamily
  return detected
    ? `Auf der Homepage erkannt: „${detected}“. Aus Datenschutzgründen übernehmen wir sie nicht automatisch; ihr könnt die Schriftdatei unter „Eigene Schrift“ hochladen.`
    : ''
})

async function searchHomepage() {
  suggestionDone.value = false
  suggestionError.value = ''
  const key = activeLevel.value === 'department' ? `department:${activeDepartmentId.value}` : `organization:${organizationId.value}`
  const searchedFor = groupKey.value
  if (websiteUrl.value.trim() !== (savedBrandWebsiteUrls.value[key] ?? '') && !(await saveWebsite())) return
  // Die Erkennung kostet Geld und gilt der Gruppe, fuer die sie verlangt wurde.
  if (groupKey.value !== searchedFor) return
  await startAnalysis()
}

// Genau die Formate, die der Logo-Upload akzeptiert, und das multipart-Limit der API
// (apps/api/src/app.ts, fileSize 8 MiB).
const ANALYSIS_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml']
const ANALYSIS_LOGO_MAX_BYTES = 8 * 1024 * 1024

async function downloadLogo(logo: { signedUrl: string }): Promise<File | null> {
  try {
    const downloaded = await fetch(logo.signedUrl)
    // fetch lehnt bei 4xx/5xx nicht ab; sonst wuerde der Fehlerbody als Logo gespeichert.
    if (!downloaded.ok) return null
    const blob = await downloaded.blob()
    const mimeType = blob.type.split(';')[0]!.trim().toLowerCase()
    if (!ANALYSIS_LOGO_MIME_TYPES.includes(mimeType)) return null
    if (blob.size === 0 || blob.size > ANALYSIS_LOGO_MAX_BYTES) return null
    return new File([blob], `homepage-logo.${mimeType.split('/')[1]!.split('+')[0]}`, { type: mimeType })
  } catch {
    return null
  }
}

const { refreshBrandRevision } = useBrandRevision()

// Die Datei kommt sofort in die Bibliothek; als Logo gilt sie erst mit "Speichern". Kein loadAll():
// die neue Zeile wird angehaengt. Der Upload ist inhaltsadressiert, dieselbe Datei hat dieselbe id.
async function uploadFoundLogo(departmentId: string | null, logo: { signedUrl: string }): Promise<string | null> {
  const file = await downloadLogo(logo)
  if (!file || !organizationId.value) return null
  const formData = new FormData()
  formData.append('organizationId', organizationId.value)
  if (departmentId) formData.append('departmentId', departmentId)
  formData.append('kind', 'logo_primary')
  formData.append('file', file)
  try {
    const uploaded = await api.request('/v1/brand/assets', { method: 'POST', body: formData }, BrandAssetSchema)
    refreshBrandRevision()
    if (!assets.value.some((asset) => asset.id === uploaded.id)) assets.value = [...assets.value, uploaded]
    return uploaded.id
  } catch {
    return null
  }
}

// Das kuratierte Schriftpaar bleibt Vereinssache (packages/domain/src/brand.ts). Eine eigene
// Schriftdatei hat Vorrang; dann gibt es nichts vorzuschlagen.
const suggestedPairing = computed(() => {
  if (activeLevel.value !== 'organization' || org.displayFontAssetId || org.bodyFontAssetId) return null
  const pairing = curatedFontPairings.find((entry) => entry.key === found.value?.suggestedFontPairingKey)
  return pairing && pairing.displayFontKey !== org.displayFontKey ? pairing : null
})

function applySuggestion(result: BrandWebsiteAnalysisResult) {
  // Gesperrte Felder bleiben: sonst lehnte das Speichern die ganze Gruppe mit field_locked ab.
  for (const field of ['primaryColor', 'accentColor'] as const)
    if (!lockedForActiveLevel.value.has(field)) changeColor(field, result[field])
  if (suggestedPairing.value) selectFontPairing(suggestedPairing.value)
}

async function takeFound(logoIndex: number | null) {
  const result = found.value
  if (!result) return
  const takenFor = groupKey.value
  takingSuggestion.value = true
  suggestionError.value = ''
  try {
    applySuggestion(result)
    const logo = logoIndex === null ? undefined : result.logoCandidates[logoIndex]
    if (logo && !logoLocked.value) {
      const assetId = await uploadFoundLogo(activeDepartmentId.value, logo)
      // Nach einem Gruppenwechsel waehrend des Hochladens gehoerte das Logo der falschen Gruppe.
      if (groupKey.value !== takenFor) return
      if (!assetId) suggestionError.value = 'Das Logo konnte nicht übernommen werden. Die Farben sind übernommen.'
      else if (activeLogoAssetId() !== assetId) toggleLogoAsset(assetId)
    }
    suggestionDone.value = true
  } finally {
    takingSuggestion.value = false
  }
}

await loadAll()

watch(organizationId, () => { void loadAll() })
watch([activeDepartmentId, activeTeamId], () => {
  ensureActiveProfile()
  errorMessage.value = ''
}, { immediate: true })

onBeforeRouteLeave(async () => !hasUnsaved() || await confirmAction({ title: 'Ohne Speichern verlassen?', description: 'Eure Änderungen an der Marke gehen verloren.', action: 'Verlassen' }))

usePageSaveFab({ label: 'Speichern', save: async () => { await save() }, saving, visible: dirty })
</script>

<template>
  <div>
    <PageHeader title="Marke">
      So seht ihr in Vereinsfunk und in euren Beiträgen aus.
    </PageHeader>

    <div v-if="loading" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</div>
    <div v-else-if="loadError" class="card p-8 text-center text-sm font-semibold text-destructive">
      Die Markendaten konnten nicht geladen werden. Bitte lade die Seite neu.
    </div>
    <template v-else>
      <div v-if="dirty" role="status" class="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2 text-sm">
        <span class="mr-auto font-semibold">Noch nicht gespeichert</span>
        <button type="button" class="focus-ring min-h-11 rounded-xl px-3 font-semibold underline" :disabled="saving" @click="discard">Verwerfen</button>
      </div>
      <p v-if="errorMessage" role="alert" class="mb-4 text-sm text-destructive">{{ errorMessage }}</p>

      <div class="grid items-start gap-6" :class="showsEditor && 'lg:grid-cols-[minmax(0,1fr)_20rem]'">
        <div class="min-w-0 space-y-6">
          <section v-if="!showsEditor" class="card p-6">
            <h2 class="font-display text-lg font-bold">{{ groupName }} sieht aus wie {{ parentName }}</h2>
            <p class="mt-1 text-sm text-muted-foreground">
              {{ overridesAllowed ? 'Logo, Farben und Schrift kommen von dort. Ändert sich dort etwas, ändert es sich auch hier.' : 'Die Marke ist dort vorgegeben.' }}
            </p>
            <button v-if="overridesAllowed" type="button" class="focus-ring mt-4 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-white" @click="openEditor">Eigene Marke festlegen</button>
          </section>

          <template v-else>
            <BrandHomepageCard
              v-if="hasHomepage"
              v-model:url="websiteUrl"
              :locked="lockedForActiveLevel.has('websiteUrl')"
              :running="analysisStarting || analysisStatus === 'pending' || analysisStatus === 'running'"
              :busy="saving || takingSuggestion"
              :error-message="homepageError"
              :found="found"
              :detected-font-notice="detectedFontNotice"
              :suggested-font="suggestedPairing?.label ?? ''"
              @search="searchHomepage"
              @take="takeFound"
              @dismiss="suggestionDone = true"
            />
            <BrandLogoSection
              :own-logo-assets="ownLogoAssets"
              :selectable-logo-assets="selectableLogoAssets"
              :asset-signed-urls="assetSignedUrls"
              :active-logo-asset-id="activeLogoAssetId()"
              :logo-locked="logoLocked"
              :uploading="uploadingAsset"
              :deleting-asset-id="deletingAsset"
              :delete-error="deleteAssetError"
              :asset-origin="assetOrigin"
              @upload="uploadLogo"
              @toggle="toggleLogoAsset"
              @remove="removeLogo"
            />
            <BrandColorRoles
              :colors="resolved"
              :own="ownColors"
              :locked="lockedForActiveLevel"
              :parent-name="parentName"
              @change="changeColor"
            />
            <BrandFontSection
              :level="activeLevel"
              :parent-name="parentName"
              :display-font-key="org.displayFontKey"
              :uploading="uploadingAsset"
              :upload-error="uploadError"
              :pending-license-assets="pendingLicenseAssets"
              :license-draft-for="licenseDraftFor"
              :confirming-license-asset-id="confirmingLicense"
              :selectable-font-assets="selectableFontAssets"
              :active-font-asset-ids="{ display: activeFontAssetId('display'), body: activeFontAssetId('body') }"
              :locked="lockedForActiveLevel"
              :asset-origin="assetOrigin"
              @select-pairing="selectFontPairing"
              @upload="uploadAsset($event, 'font')"
              @confirm-license="confirmLicense"
              @toggle-font="toggleFontAsset"
            />
          </template>

          <BrandGroupRules
            v-if="activeLevel === 'organization'"
            title="Abteilungen dürfen eine eigene Marke haben"
            :name="groupName"
            :allowed="org.allowDepartmentOverrides"
            :locked-fields="org.lockedFields"
            @update:allowed="org.allowDepartmentOverrides = $event"
            @update:locked-fields="org.lockedFields = $event"
          />
          <BrandGroupRules
            v-else-if="activeLevel === 'department' && activeDepartmentOverride && org.allowDepartmentOverrides"
            title="Mannschaften dürfen eine eigene Marke haben"
            :name="groupName"
            :allowed="activeDepartmentOverride.allowTeamOverrides ?? true"
            :locked-fields="null"
            @update:allowed="overrideFor(activeDepartmentId!).allowTeamOverrides = $event"
          />

          <button
            v-if="activeLevel !== 'organization' && hasSavedBrand"
            type="button"
            class="focus-ring min-h-11 text-sm font-semibold text-destructive underline"
            :disabled="saving"
            @click="dropOwnBrand"
          >
            Wieder wie {{ parentName }} aussehen
          </button>
        </div>

        <BrandPreview v-if="showsEditor" :name="groupName" :brand="resolved" :logo-url="logoUrl" :font-url="fontUrl" class="order-first lg:sticky lg:top-6 lg:order-none" />
      </div>
    </template>
  </div>
</template>
