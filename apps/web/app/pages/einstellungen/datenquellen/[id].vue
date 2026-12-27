<script setup lang="ts">
import {
  IntegrationSourceSchema,
  IntegrationSyncConflictSchema,
  IntegrationSyncRunSchema,
  PlayerboardVeoSyncAcceptedSchema,
  SyncSourceResponseSchema,
  type IntegrationSource,
  type IntegrationSyncConflict,
  type IntegrationSyncRun,
} from '@vereinsfunk/contracts'
import { useDataSources } from '../../../composables/useDataSources'
import { ApiRequestError } from '../../../utils/apiClient'
import { hasChanges, MAPPING_TARGETS, needsKind, runSummary, SOURCE_KINDS, sourceLine, syncDomains, syncErrorText, toFieldMapping, workerOutcome } from '../../../utils/dataSources'

// Plan 062, PR 4: eine Quelle. Jeder Abruf zeigt zuerst, was sich aendern wuerde.
const route = useRoute()
const { api, organizationTimezone, can, sources, loading, loadError, reload } = await useDataSources()

const source = computed(() => sources.value.find((item) => item.id === route.params.id) ?? null)
const canManage = computed(() => Boolean(source.value) && can('integration.manage', source.value!.departmentId ?? undefined))
const path = computed(() => `/v1/integration-sources/${route.params.id}`)

// --- Verlauf und offene Fragen --------------------------------------------------------------

const runs = ref<IntegrationSyncRun[]>([])
const questions = ref<IntegrationSyncConflict[]>([])
const historyError = ref('')
// Nur der zuletzt gestartete Abruf schreibt: beim Wechsel der Quelle kaeme sonst die alte Antwort an.
const historyRequests = useLatestRequest()

async function loadHistory(): Promise<boolean> {
  const isLatest = historyRequests.begin()
  historyError.value = ''
  try {
    const [loadedRuns, pending] = await Promise.all([
      api.request(`${path.value}/sync-runs`, {}, IntegrationSyncRunSchema.array()),
      api.request(`${path.value}/conflicts`, { query: { resolution: 'pending' } }, IntegrationSyncConflictSchema.array()),
    ])
    if (!isLatest()) return false
    runs.value = loadedRuns
    questions.value = pending
    return true
  } catch {
    if (isLatest()) historyError.value = 'Verlauf und offene Fragen konnten nicht geladen werden.'
    return false
  }
}

// --- Abrufen ----------------------------------------------------------------------------------

const file = ref<File | null>(null)
const preview = ref<IntegrationSyncRun | null>(null)
const busy = ref(false)
const errorMessage = ref('')
const message = ref('')
// Ueber die API angelegte Quellen koennen mehreres liefern; dann waehlt die Person, was sie holt.
const domains = computed(() => (source.value ? syncDomains(source.value) : []))
const chosenDomain = ref('')
const domain = computed(() => domains.value.find((item) => item === chosenDomain.value) ?? domains.value[0])

watch(() => source.value?.id, (id) => {
  runs.value = []
  questions.value = []
  preview.value = null
  file.value = null
  errorMessage.value = ''
  message.value = ''
  if (id) void loadHistory()
}, { immediate: true })

watch(preview, (run) => { if (!run) file.value = null })

function chooseFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  preview.value = null
}

async function sync(mode: 'dry_run' | 'apply') {
  if (!source.value || !domain.value) return
  errorMessage.value = ''
  message.value = ''
  if (source.value.transport === 'file' && !file.value) {
    errorMessage.value = 'Bitte zuerst eine Datei wählen.'
    return
  }
  let body: FormData | { mode: string; domain: string } = { mode, domain: domain.value }
  if (source.value.transport === 'file') {
    body = new FormData()
    body.append('mode', mode)
    body.append('domain', domain.value)
    body.append('file', file.value!)
  }
  const sourceId = source.value.id
  busy.value = true
  try {
    const { run } = await api.request(`${path.value}/sync`, { method: 'POST', body }, SyncSourceResponseSchema)
    if (route.params.id !== sourceId) return
    if (run.status !== 'succeeded') {
      errorMessage.value = run.status === 'aborted_loss_threshold'
        ? 'Abgebrochen: Es wäre zu viel weggefallen. Prüft die Quelle, oder erhöht die Grenze unter „Mehr“.'
        : 'Der Abruf ist fehlgeschlagen.'
    } else if (mode === 'dry_run') preview.value = run
    else {
      preview.value = null
      message.value = 'Übernommen.'
    }
    await Promise.all([loadHistory(), reload()])
  } catch (error) {
    errorMessage.value = syncErrorText(error instanceof ApiRequestError ? error.code : '')
  } finally {
    busy.value = false
  }
}

// HTTP-Quellen (Veo, Paket 053) laufen im Worker: die Antwort bestaetigt nur das Einreihen. Ein
// haengender Lauf meldet sich nie zurueck, deshalb mit Frist und Abbruch beim Verlassen.
const HTTP_SYNC_WAIT_MS = 2 * 60 * 1000
let unmounted = false
onUnmounted(() => { unmounted = true })

async function syncInWorker() {
  errorMessage.value = ''
  message.value = ''
  const sourceId = route.params.id
  busy.value = true
  try {
    const queued = await api.request(`${path.value}/sync`, { method: 'POST', body: {} }, PlayerboardVeoSyncAcceptedSchema)
    message.value = 'Abruf gestartet. Das Ergebnis erscheint gleich im Verlauf.'
    const deadline = Date.now() + HTTP_SYNC_WAIT_MS
    while (!unmounted && route.params.id === sourceId && Date.now() < deadline) {
      if (!(await loadHistory())) break
      const run = runs.value.find((item) => item.id === queued.runId)
      if (run && run.status !== 'running') break
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    if (unmounted) return
    await reload()
    if (route.params.id !== sourceId) return
    const outcome = workerOutcome(runs.value.find((item) => item.id === queued.runId)?.status ?? 'running')
    message.value = outcome.message
    errorMessage.value = outcome.error
  } catch (error) {
    errorMessage.value = syncErrorText(error instanceof ApiRequestError ? error.code : '')
  } finally {
    busy.value = false
  }
}

const questionBusy = ref<string | null>(null)
async function resolve(conflict: IntegrationSyncConflict, resolution: 'keep_current' | 'ignore_permanently') {
  questionBusy.value = conflict.id
  errorMessage.value = ''
  try {
    await api.request(`/v1/integration-sync-conflicts/${conflict.id}`, { method: 'PATCH', body: { resolution } }, IntegrationSyncConflictSchema)
    await loadHistory()
  } catch (error) {
    // Dieselbe Frage ist schon dauerhaft abgelehnt: dann ist das Ziel erreicht.
    if (error instanceof ApiRequestError && error.code === 'fingerprint_already_ignored') await loadHistory()
    else errorMessage.value = 'Die Entscheidung konnte nicht gespeichert werden.'
  } finally {
    questionBusy.value = null
  }
}

// --- Einstellungen der Quelle -----------------------------------------------------------------

const form = reactive({ displayName: '', endpointUrl: '', lossThresholdPercent: 30 })
const mapping = ref<{ column: string; field: string }[]>([])
watch(() => source.value?.id, () => {
  if (!source.value) return
  form.displayName = source.value.displayName
  form.endpointUrl = source.value.endpointUrl ?? ''
  form.lossThresholdPercent = source.value.lossThresholdPercent
  mapping.value = Object.entries(source.value.fieldMapping).map(([column, field]) => ({ column, field }))
}, { immediate: true })

async function patch(body: Record<string, unknown>, done: string) {
  errorMessage.value = ''
  message.value = ''
  busy.value = true
  try {
    await api.request(path.value, { method: 'PATCH', body }, IntegrationSourceSchema)
    preview.value = null
    message.value = done
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof ApiRequestError && error.code === 'endpoint_not_allowed'
      ? syncErrorText(error.code)
      : 'Die Änderung konnte nicht gespeichert werden.'
  } finally {
    busy.value = false
  }
}

async function save(current: IntegrationSource) {
  const fieldMapping = toFieldMapping(mapping.value)
  // Ohne Zuordnung laese der naechste Abruf keine einzige Spalte.
  if (current.transport === 'file' && !Object.keys(fieldMapping).length) {
    errorMessage.value = 'Bitte mindestens eine Spalte zuordnen.'
    return
  }
  await patch({
    displayName: form.displayName.trim(),
    lossThresholdPercent: Number(form.lossThresholdPercent) || 30,
    ...(current.transport === 'ical' ? { endpointUrl: form.endpointUrl.trim() } : {}),
    ...(current.transport === 'file' ? { fieldMapping } : {}),
  }, 'Gespeichert.')
}

// Aeltere Kalender-Links erlauben nur Personen; sie werden einmal gefragt, was sie liefern sollen.
const linkKinds = computed(() => SOURCE_KINDS.filter((kind) => kind.key !== 'people' && (kind.key !== 'fixtures' || source.value?.departmentId)))

const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
</script>

<template>
  <div>
    <PageHeader :title="source?.displayName ?? 'Datenquelle'" back-to="/einstellungen/datenquellen" back-label="Zurück zu den Datenquellen">
      <template v-if="source">{{ sourceLine(source, organizationTimezone) }}</template>
    </PageHeader>

    <p v-if="loading && !source" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <p v-else-if="loadError" role="alert" class="card p-5 text-sm text-destructive">{{ loadError }}</p>
    <EmptyState v-else-if="!source || !canManage" class="card">Diese Quelle gibt es nicht, oder du darfst sie nicht verwalten.</EmptyState>
    <div v-else class="grid max-w-3xl gap-5">
      <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
      <p v-if="message" role="status" class="text-sm text-success">{{ message }}</p>

      <section v-if="needsKind(source)" class="card p-6" aria-labelledby="kind-heading">
        <h2 id="kind-heading" class="font-display text-lg font-bold">Was soll dieser Link liefern?</h2>
        <p class="mt-1 text-sm text-muted-foreground">Bisher holt er weder Spiele noch Termine.</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <ShadcnButton v-for="kind in linkKinds" :key="kind.key" variant="outline" class="min-h-11" :disabled="busy" @click="patch({ enabledDomains: [kind.key] }, 'Gespeichert.')">{{ kind.label }}</ShadcnButton>
        </div>
      </section>

      <section v-else class="card p-6" aria-labelledby="sync-heading">
        <h2 id="sync-heading" class="font-display text-lg font-bold">{{ preview ? 'Das würde sich ändern' : 'Neuen Stand holen' }}</h2>
        <template v-if="preview">
          <p class="mt-1 text-sm text-muted-foreground">Noch ist nichts gespeichert.</p>
          <p v-if="!hasChanges(preview)" class="mt-3 text-sm">Alles ist schon auf dem neuesten Stand.</p>
          <ul v-if="runSummary(preview).length" class="mt-3 list-disc pl-5 text-sm"><li v-for="line in runSummary(preview)" :key="line">{{ line }}</li></ul>
          <div class="mt-4 flex flex-wrap gap-2">
            <ShadcnButton v-if="hasChanges(preview)" class="min-h-11" :disabled="busy" @click="sync('apply')">Übernehmen</ShadcnButton>
            <ShadcnButton variant="ghost" class="min-h-11" :disabled="busy" @click="preview = null">{{ hasChanges(preview) ? 'Abbrechen' : 'Schließen' }}</ShadcnButton>
          </div>
        </template>
        <template v-else-if="source.transport === 'http'">
          <p class="mt-1 text-sm text-muted-foreground">Holt neue Spiele und Werte im Hintergrund. Eingerichtet wird Veo im <NuxtLink to="/playerboard/veo" class="underline">PlayerBoard</NuxtLink>.</p>
          <ShadcnButton class="mt-4 min-h-11" :disabled="busy || !source.enabled" @click="syncInWorker">Jetzt abrufen</ShadcnButton>
        </template>
        <template v-else>
          <p class="mt-1 text-sm text-muted-foreground">{{ source.enabled ? 'Du siehst zuerst, was sich ändern würde.' : 'Die Quelle ist ausgeschaltet.' }}</p>
          <div v-if="domains.length > 1" class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Was holen?">
            <ShadcnButton v-for="item in domains" :key="item" :variant="domain === item ? 'default' : 'outline'" class="min-h-11" :aria-pressed="domain === item" @click="chosenDomain = item">{{ SOURCE_KINDS.find((kind) => kind.key === item)?.label ?? item }}</ShadcnButton>
          </div>
          <label v-if="source.transport === 'file'" class="mt-4 block text-sm font-bold">
            Datei aus eurer Mitgliederverwaltung
            <input type="file" accept=".csv,.xlsx,.xls" class="focus-ring mt-1 block min-h-11 w-full text-sm font-normal" @change="chooseFile" />
          </label>
          <ShadcnButton class="mt-4 min-h-11" :disabled="busy || !source.enabled" @click="sync('dry_run')">Jetzt nachsehen</ShadcnButton>
        </template>
      </section>

      <p v-if="historyError" role="alert" class="text-sm text-destructive">{{ historyError }}</p>
      <section v-if="questions.length" class="card p-6" aria-labelledby="questions-heading">
        <h2 id="questions-heading" class="font-display text-lg font-bold">Offene Fragen</h2>
        <p class="mb-4 mt-1 text-sm text-muted-foreground">Eure Antwort ändert keine Daten. Stimmt der Wert der Quelle, ändert ihn hier von Hand oder korrigiert die Quelle und holt den Stand neu.</p>
        <IntegrationConflictList :conflicts="questions" :busy-id="questionBusy" @resolve="resolve" />
      </section>

      <details class="card p-6">
        <summary class="focus-ring min-h-11 cursor-pointer font-display text-lg font-bold">Mehr</summary>
        <form class="mt-4 grid gap-4" @submit.prevent="save(source)">
          <label class="text-sm font-bold">Name<input v-model="form.displayName" required maxlength="160" :class="field" /></label>
          <label v-if="source.transport === 'ical'" class="text-sm font-bold">Kalender-Link<input v-model="form.endpointUrl" type="url" required :class="field" /></label>
          <div v-if="source.transport === 'file'">
            <p class="mb-2 text-sm font-bold">Spalten eurer Datei</p>
            <IntegrationMappingRowsEditor v-model="mapping" :targets="MAPPING_TARGETS" />
          </div>
          <label class="text-sm font-bold">
            Abbrechen, wenn mehr als so viel Prozent wegfallen würden
            <input v-model.number="form.lossThresholdPercent" type="number" min="1" max="100" :class="field" />
          </label>
          <div class="flex flex-wrap gap-2">
            <ShadcnButton type="submit" class="min-h-11" :disabled="busy">Speichern</ShadcnButton>
            <ShadcnButton type="button" variant="outline" class="min-h-11" :disabled="busy" @click="patch({ enabled: !source.enabled }, source.enabled ? 'Ausgeschaltet.' : 'Eingeschaltet.')">{{ source.enabled ? 'Quelle ausschalten' : 'Quelle einschalten' }}</ShadcnButton>
          </div>
        </form>
        <h3 class="mt-6 text-sm font-bold">Verlauf</h3>
        <IntegrationRunHistory :runs="runs" />
      </details>
    </div>
  </div>
</template>
