<script setup lang="ts">
import {
  ChangeSubscriptionPlanRequestSchema,
  StorageUsageResponseSchema,
  SubscriptionPlanSchema,
  SubscriptionSummarySchema,
  type AppModule,
  type MediaOrigin,
  type StorageUsageResponse,
  type SubscriptionPlan,
  type SubscriptionSummary,
} from '@vereinsfunk/contracts'
import { appModuleOrder, appModuleRegistry } from '../../modules/registry'
import { modulesOutsidePlan, unavailableModules } from '../../modules/moduleOffer'
import { ApiRequestError } from '../../utils/apiClient'
import { formatPlanPrice, MEDIA_ORIGIN_LABELS } from '../../utils/planLimits'

// Plan 021: Tarif, Speicher- und Beitragskontingente des eigenen Vereins -- Balken mit
// absoluten Zahlen daneben, keine Instagram-Fachbegriffe, keine Kosten-/Tokenzahl (siehe
// plans/021, "Fachliches Modell"). ai_image/ai_video sind spezifiziert, aber noch wirkungslos
// (keine Erzeugung existiert) -- als "bald verfügbar" markiert, nicht verschwiegen.
const MEDIA_ORIGIN_AVAILABLE: Record<MediaOrigin, boolean> = { own_upload: true, ai_image: false, ai_video: false }

const api = useApiClient()
const { organizationId, level: activeScopeLevel } = await useActiveScope()
const { entries: moduleEntries, refresh: refreshModules } = await useScopeModules()
const isOrganizationScope = computed(() => activeScopeLevel.value === 'organization')
const canView = computed(() => useCan('organization.manage', { organizationId: organizationId.value ?? '' }) || useCan('billing.manage', { organizationId: organizationId.value ?? '' }))
// Der Tarif gehoert zum Verein, nicht zu einer Abteilung. Auch eine Person mit
// Abrechnungsrolle wechselt ihn deshalb erst nach dem Wechsel in den Vereinsbereich.
const canChangePlan = computed(() => isOrganizationScope.value && useCan('billing.manage', { organizationId: organizationId.value ?? '' }))

const loading = ref(true)
const errorMessage = ref('')
const actionError = ref('')
const saving = ref(false)

const summary = ref<SubscriptionSummary | null>(null)
const plans = ref<SubscriptionPlan[]>([])
const storageBreakdown = ref<StorageUsageResponse | null>(null)
const selectedPlanKey = ref('')
const showPlans = ref(false)

// Der eigene Tarif kann ein individueller sein, der in der Liste der waehlbaren fehlt.
const ownModules = computed(() => {
  const missing = [...modulesOutsidePlan(moduleEntries.value), ...unavailableModules(moduleEntries.value)]
  return moduleLabels(appModuleOrder.filter((module) => !missing.includes(module)))
})

function moduleLabels(modules: readonly AppModule[]): string {
  return modules.map((module) => appModuleRegistry[module].label).join(', ') || 'keine'
}
function formatQuota(value: number): string {
  return new Intl.NumberFormat('de-DE').format(value)
}

const { reload, ready } = useScopedLoad(() => (canView.value ? organizationId.value : null), async (currentOrganizationId, isLatest) => {
  if (!currentOrganizationId) { loading.value = false; return }
  loading.value = true
  errorMessage.value = ''
  try {
    // Die Module haengen am Tarif: mitladen, damit sie zu ihm passen und Schloesser in der Leiste sofort stimmen.
    const [summaryResponse, plansResponse, storageResponse] = await Promise.all([
      api.request('/v1/subscription', { query: { organizationId: currentOrganizationId } }, SubscriptionSummarySchema),
      api.request('/v1/subscription/plans', {}, SubscriptionPlanSchema.array()),
      api.request('/v1/storage/usage', { query: { organizationId: currentOrganizationId } }, StorageUsageResponseSchema),
      refreshModules(),
    ])
    if (!isLatest()) return
    summary.value = summaryResponse
    plans.value = plansResponse
    storageBreakdown.value = storageResponse
    selectedPlanKey.value = summaryResponse.plan.key
    showPlans.value = false
  } catch {
    if (isLatest()) errorMessage.value = 'Der Tarif konnte nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

async function choosePlan(plan: SubscriptionPlan) {
  if (!(await confirmAction({ title: `Zu „${plan.displayName}“ wechseln?`, description: `${formatPlanPrice(plan.monthlyPriceCents, plan.currency)} im Monat, mit den Modulen: ${moduleLabels(plan.includedModules)}.`, action: 'Wechseln' }))) return
  selectedPlanKey.value = plan.key
  await changePlan()
}

/** Was ein Tarif erlaubt, in einem Satz je Grenze. */
const planLines = (plan: SubscriptionPlan) => [
  `Module: ${moduleLabels(plan.includedModules)}`,
  `Speicher: ${plan.storageBytes === null ? 'unbegrenzt' : formatBytes(plan.storageBytes)}`,
  ...(['own_upload', 'ai_image', 'ai_video'] as const).map((origin) =>
    `${MEDIA_ORIGIN_LABELS[origin]}${MEDIA_ORIGIN_AVAILABLE[origin] ? '' : ' (bald)'}: ${plan.contentLimits.find((limit) => limit.mediaOrigin === origin)?.maxPerMonth ?? 'unbegrenzt'} im Monat`),
]

const STORAGE_SOURCES = [['ownUploads', 'Eigene Beiträge'], ['renderedMedia', 'Gerenderte Medien'], ['brandAssets', 'Marke'], ['trainingPhotos', 'Trainingsfotos'], ['cardPhotos', 'Kartenfotos']] as const

async function changePlan() {
  if (!canChangePlan.value || !organizationId.value || !summary.value || selectedPlanKey.value === summary.value.plan.key) return
  saving.value = true
  actionError.value = ''
  try {
    const body = ChangeSubscriptionPlanRequestSchema.parse({ planKey: selectedPlanKey.value })
    await api.request('/v1/subscription/plan', { method: 'POST', body: { organizationId: organizationId.value, ...body } })
    await reload()
  } catch (error) {
    actionError.value = error instanceof ApiRequestError && error.code === 'module_has_active_publications'
      ? 'Dieser Tarif enthält Social Media nicht. Der Wechsel geht erst, wenn keine Veröffentlichungen mehr eingeplant sind oder laufen.'
      : 'Tarifwechsel fehlgeschlagen.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Einstellungen">Euer Tarif und was ihr davon schon nutzt.</PageHeader>

    <p v-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <p v-else-if="!canView" class="card p-8 text-center text-sm text-muted-foreground">Den Tarif sieht nur die Vereinsleitung.</p>
    <p v-else-if="errorMessage" role="alert" class="card p-5 text-sm text-destructive">{{ errorMessage }}</p>
    <div v-else-if="summary" class="grid max-w-3xl gap-5">
      <section class="card p-6" aria-labelledby="plan-heading">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="plan-heading" class="font-display text-lg font-bold">{{ summary.plan.displayName }}</h2>
            <p class="mt-1 text-sm text-muted-foreground">{{ formatPlanPrice(summary.plan.monthlyPriceCents, summary.plan.currency) }} im Monat<template v-if="moduleEntries">, mit: {{ ownModules }}</template></p>
          </div>
          <ShadcnButton variant="outline" class="min-h-11" :aria-expanded="showPlans" @click="showPlans = !showPlans">{{ showPlans ? 'Schließen' : canChangePlan ? 'Tarif wechseln' : 'Tarife vergleichen' }}</ShadcnButton>
        </div>
        <p v-if="summary.isStorageOverridden || summary.isStructureOverridden" class="mt-3 text-sm font-semibold text-warning">Für euren Verein gelten eigene Grenzen.</p>
        <p v-if="actionError" role="alert" class="mt-3 text-sm text-destructive">{{ actionError }}</p>
        <ul v-if="showPlans" class="mt-5 grid gap-3 sm:grid-cols-3">
          <li v-for="plan in plans" :key="plan.key" class="flex flex-col gap-2 rounded-2xl border border-border p-4" :class="plan.key === summary.plan.key ? 'bg-muted' : ''">
            <h3 class="font-bold">{{ plan.displayName }}</h3>
            <p class="font-display text-lg font-bold">{{ formatPlanPrice(plan.monthlyPriceCents, plan.currency) }}</p>
            <ul class="flex-1 text-sm text-muted-foreground"><li v-for="line in planLines(plan)" :key="line">{{ line }}</li></ul>
            <p v-if="plan.key === summary.plan.key" class="min-h-11 text-sm font-semibold">Euer Tarif</p>
            <ShadcnButton v-else-if="canChangePlan" class="min-h-11" :disabled="saving" @click="choosePlan(plan)">Auswählen</ShadcnButton>
          </li>
        </ul>
      </section>

      <section class="card p-6" aria-labelledby="usage-heading">
        <h2 id="usage-heading" class="font-display text-lg font-bold">Verbrauch</h2>
        <p class="mb-4 mt-1 text-sm text-muted-foreground">Beiträge, KI-Bilder und KI-Videos zählen je Monat.</p>
        <div class="space-y-3">
          <UsageBar label="Speicher" :used="summary.usage.storageBytes" :max="summary.limits.storageBytes" :format-value="formatBytes" />
          <UsageBar v-for="quota in summary.contentQuotas" :key="quota.mediaOrigin" :label="MEDIA_ORIGIN_LABELS[quota.mediaOrigin]" :used="quota.used" :max="quota.maxPerMonth" :format-value="formatQuota" />
          <UsageBar label="Mannschaften" :used="summary.usage.teams" :max="summary.limits.maxTeams" :format-value="formatQuota" />
          <UsageBar label="Abteilungen" :used="summary.usage.departments" :max="summary.limits.maxDepartments" :format-value="formatQuota" />
        </div>
        <p v-if="summary.contentQuotas.some((quota) => quota.mediaOrigin === 'ai_video' && quota.maxDurationSeconds !== null)" class="mt-3 text-sm text-muted-foreground">
          KI-Videos bis {{ summary.contentQuotas.find((quota) => quota.mediaOrigin === 'ai_video')?.maxDurationSeconds }} Sekunden Länge.
        </p>
        <details v-if="storageBreakdown" class="mt-4">
          <summary class="focus-ring min-h-11 cursor-pointer text-sm font-semibold">Wofür der Speicher draufgeht</summary>
          <dl class="mt-2 divide-y divide-border text-sm">
            <div v-for="[key, label] in STORAGE_SOURCES" :key="key" class="flex justify-between gap-4 py-2"><dt>{{ label }}</dt><dd class="font-semibold">{{ formatBytes(storageBreakdown.breakdown[key]) }}</dd></div>
          </dl>
        </details>
      </section>

      <p class="text-sm text-muted-foreground">Welche Abteilung welches Modul nutzt, steht auf ihrer Seite unter <NuxtLink to="/struktur" class="focus-ring font-semibold underline">Abteilungen</NuxtLink>.</p>
    </div>
  </div>
</template>
