<script setup lang="ts">
import {
  RetentionDeletionSchema,
  RetentionSettingsSchema,
  RunRetentionResponseSchema,
  type RetentionDeletion,
  type RunRetentionResponse,
} from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../../composables/useClubAdmin'
import { germanDate, RETENTION_LABELS, retentionDue } from '../../../utils/privacy'

// Plan 062, PR 5: erst sehen, was faellig ist, dann mit Bestaetigung loeschen.
const { api, organizationId, canManage, clubId } = await useClubAdmin()

const draft = ref<{ rawMediaDays: number; derivativeEnabled: boolean; derivativeDays: number; auditEventDays: number; consentEvidenceYears: number; statusEventDays: number } | null>(null)
const deletions = ref<RetentionDeletion[]>([])
const preview = ref<RunRetentionResponse | null>(null)
const loading = ref(true)
const loadError = ref('')
const errorMessage = ref('')
const message = ref('')
const busy = ref(false)

const { ready } = useScopedLoad(() => clubId.value, async (id, isLatest) => {
  draft.value = null
  deletions.value = []
  preview.value = null
  errorMessage.value = ''
  message.value = ''
  loadError.value = ''
  if (!id) { loading.value = false; return }
  loading.value = true
  try {
    const [settings, loaded] = await Promise.all([
      api.request(`/v1/organizations/${id}/retention-settings`, {}, RetentionSettingsSchema),
      api.request(`/v1/organizations/${id}/retention-deletions`, {}, RetentionDeletionSchema.array()),
    ])
    if (!isLatest()) return
    draft.value = { ...settings, derivativeEnabled: settings.derivativeDays !== null, derivativeDays: settings.derivativeDays ?? 90 }
    deletions.value = loaded
  } catch {
    if (isLatest()) loadError.value = 'Die Fristen konnten nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const due = computed(() => (preview.value ? retentionDue(preview.value.results) : []))

async function save() {
  const id = organizationId.value
  const values = draft.value
  if (!id || !values) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    await api.request(`/v1/organizations/${id}/retention-settings`, {
      method: 'PUT',
      body: {
        rawMediaDays: values.rawMediaDays,
        derivativeDays: values.derivativeEnabled ? values.derivativeDays : null,
        auditEventDays: values.auditEventDays,
        consentEvidenceYears: values.consentEvidenceYears,
        statusEventDays: values.statusEventDays,
      },
    }, RetentionSettingsSchema)
    if (organizationId.value !== id) return
    // Neue Fristen, neuer Stichtag: die alte Ansicht gilt nicht mehr.
    preview.value = null
    message.value = 'Gespeichert.'
  } catch {
    if (organizationId.value !== id) return
    errorMessage.value = 'Die Fristen konnten nicht gespeichert werden.'
  } finally {
    busy.value = false
  }
}

async function run(dryRun: boolean) {
  const id = organizationId.value
  if (!id) return
  if (!dryRun && !(await confirmAction({ title: 'Jetzt endgültig löschen?', description: 'Alles, was in der Liste steht, wird gelöscht. Das lässt sich nicht zurücknehmen.', action: 'Endgültig löschen' }))) return
  if (organizationId.value !== id) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  // Ein Loeschlauf hat unwiderruflich geloescht, sobald die erste Anfrage gelingt. Scheitert nur
  // das Nachladen der Loeschliste, darf er nicht als fehlgeschlagen gemeldet werden.
  let ran = false
  try {
    const result = await api.request(`/v1/organizations/${id}/retention/run`, { method: 'POST', body: { dryRun } }, RunRetentionResponseSchema)
    ran = true
    if (organizationId.value !== id) return
    if (dryRun) preview.value = result
    else {
      preview.value = null
      message.value = 'Gelöscht.'
      deletions.value = await api.request(`/v1/organizations/${id}/retention-deletions`, {}, RetentionDeletionSchema.array())
    }
  } catch {
    if (organizationId.value !== id) return
    errorMessage.value = ran ? 'Gelöscht wurde, die Liste darunter konnte aber nicht aktualisiert werden. Bitte lade die Seite neu.' : 'Das hat nicht geklappt.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Aufbewahrung" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">
      Was älter ist, soll weg. Ihr legt fest, wie lange etwas bleibt.
    </PageHeader>

    <ClubAdminGate :can-manage="canManage" :loading="loading" :error="loadError">
      <div v-if="draft" class="grid max-w-3xl gap-5">
        <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
        <p v-if="message" role="status" class="text-sm text-success">{{ message }}</p>

        <section class="card p-6" aria-labelledby="due-heading">
          <h2 id="due-heading" class="font-display text-lg font-bold">Was jetzt fällig ist</h2>
          <p class="mt-1 text-sm text-muted-foreground">Vereinsfunk löscht nicht von selbst. Seht ab und zu nach.</p>
          <template v-if="preview">
            <p v-if="!due.length" class="mt-3 text-sm">Nichts ist fällig.</p>
            <ul v-else class="mt-3 list-disc pl-5 text-sm"><li v-for="item in due" :key="item.label">{{ item.label }}: {{ item.count }} (älter als {{ germanDate(item.cutoffDate) }})</li></ul>
          </template>
          <div class="mt-4 flex flex-wrap gap-2">
            <ShadcnButton v-if="!preview" class="min-h-11" :disabled="busy" @click="run(true)">Nachsehen</ShadcnButton>
            <ShadcnButton v-if="preview && due.length" variant="destructive" class="min-h-11" :disabled="busy" @click="run(false)">Jetzt löschen</ShadcnButton>
            <ShadcnButton v-if="preview" variant="ghost" class="min-h-11" :disabled="busy" @click="preview = null">Schließen</ShadcnButton>
          </div>
        </section>

        <RetentionSettingsForm v-model:draft="draft" :saving="busy" @save="save" />

        <section class="card p-6" aria-labelledby="log-heading">
          <h2 id="log-heading" class="font-display text-lg font-bold">Bisher gelöscht</h2>
          <p v-if="!deletions.length" class="mt-2 text-sm text-muted-foreground">Noch nichts.</p>
          <ul v-else class="mt-2 divide-y divide-border text-sm">
            <li v-for="(entry, index) in deletions" :key="index" class="py-3">{{ RETENTION_LABELS[entry.ruleKey] }}: {{ entry.entityCount }}, älter als {{ germanDate(entry.cutoffDate) }}</li>
          </ul>
        </section>
      </div>
    </ClubAdminGate>
  </div>
</template>
