<script setup lang="ts">
import { ProcessingRecordSchema, type CreateProcessingRecordRequest, type ProcessingRecord } from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../../composables/useClubAdmin'
import { germanDate } from '../../../utils/privacy'

// Plan 062, PR 5: das Verzeichnis der Verarbeitungen.
const { api, organizationId, canManage, clubId } = await useClubAdmin()

const records = ref<ProcessingRecord[]>([])
const loading = ref(true)
const loadError = ref('')
const errorMessage = ref('')
const busy = ref(false)
// 'new' oder die Kennung der Verarbeitung, die gerade im Formular steht.
const editing = ref<string | null>(null)

const { ready } = useScopedLoad(() => clubId.value, async (id, isLatest) => {
  records.value = []
  editing.value = null
  errorMessage.value = ''
  loadError.value = ''
  if (!id) { loading.value = false; return }
  loading.value = true
  try {
    const loaded = await api.request(`/v1/organizations/${id}/processing-records`, {}, ProcessingRecordSchema.array())
    if (isLatest()) records.value = loaded
  } catch {
    if (isLatest()) loadError.value = 'Das Verzeichnis konnte nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

async function send(path: string, method: 'POST' | 'PATCH', body: unknown) {
  const id = organizationId.value
  busy.value = true
  errorMessage.value = ''
  try {
    const saved = await api.request(path, { method, body: body as Record<string, unknown> }, ProcessingRecordSchema)
    if (organizationId.value !== id) return
    records.value = method === 'POST' ? [...records.value, saved] : records.value.map((item) => (item.id === saved.id ? saved : item))
    if (editing.value === (method === 'POST' ? 'new' : saved.id)) editing.value = null
  } catch {
    if (organizationId.value !== id) return
    errorMessage.value = 'Das konnte nicht gespeichert werden.'
  } finally {
    busy.value = false
  }
}
const create = (body: CreateProcessingRecordRequest) => send(`/v1/organizations/${organizationId.value}/processing-records`, 'POST', body)
</script>

<template>
  <div>
    <PageHeader title="Wofür ihr Daten nutzt" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">
      Dieses Verzeichnis verlangt der Datenschutz. Vereinsfunk hat es für euch vorbereitet.
    </PageHeader>

    <ClubAdminGate :can-manage="canManage" :loading="loading" :error="loadError">
      <div class="grid max-w-3xl gap-4">
        <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
        <article v-for="record in records" :key="record.id" class="card p-6">
          <ProcessingRecordForm v-if="editing === record.id" :record="record" :busy="busy" @save="send(`/v1/processing-records/${record.id}`, 'PATCH', $event)" @cancel="editing = null" />
          <template v-else>
            <h2 class="font-display text-lg font-bold">{{ record.purpose }}</h2>
            <p class="mt-1 text-sm" :class="record.reviewedAt ? 'text-muted-foreground' : 'font-semibold text-warning'">{{ record.reviewedAt ? `Bestätigt am ${germanDate(record.reviewedAt)}` : 'Entwurf, bitte prüfen und bestätigen' }}</p>
            <dl class="mt-3 grid gap-2 text-sm">
              <div><dt class="inline font-semibold">Rechtsgrundlage: </dt><dd class="inline">{{ record.legalBasis }}</dd></div>
              <div v-if="record.dataCategories.length"><dt class="inline font-semibold">Daten: </dt><dd class="inline">{{ record.dataCategories.join(', ') }}</dd></div>
              <div v-if="record.subjectCategories.length"><dt class="inline font-semibold">Von wem: </dt><dd class="inline">{{ record.subjectCategories.join(', ') }}</dd></div>
              <div v-if="record.recipients.length"><dt class="inline font-semibold">Wer sie bekommt: </dt><dd class="inline">{{ record.recipients.join(', ') }}</dd></div>
              <div v-if="record.thirdCountryTransfer"><dt class="inline font-semibold">Außerhalb der EU: </dt><dd class="inline">{{ record.transferSafeguard ?? 'kein Schutz angegeben' }}</dd></div>
              <div><dt class="inline font-semibold">Wie lange: </dt><dd class="inline">{{ record.retentionNote }}</dd></div>
            </dl>
            <div class="mt-4 flex flex-wrap gap-2">
              <ShadcnButton v-if="!record.reviewedAt" class="min-h-11" :disabled="busy" @click="send(`/v1/processing-records/${record.id}`, 'PATCH', { confirmReviewed: true })">Bestätigen</ShadcnButton>
              <ShadcnButton variant="outline" class="min-h-11" @click="editing = record.id">Bearbeiten</ShadcnButton>
            </div>
          </template>
        </article>
        <EmptyState v-if="!records.length" class="card">Noch nichts eingetragen.</EmptyState>
        <section v-if="editing === 'new'" class="card p-6"><ProcessingRecordForm :busy="busy" @save="create" @cancel="editing = null" /></section>
        <ShadcnButton v-else variant="outline" class="min-h-11 justify-self-start" @click="editing = 'new'">Verarbeitung hinzufügen</ShadcnButton>
      </div>
    </ClubAdminGate>
  </div>
</template>
