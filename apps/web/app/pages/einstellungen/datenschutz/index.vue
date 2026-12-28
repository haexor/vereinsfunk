<script setup lang="ts">
import { DataSubjectRequestSchema, ProcessingRecordSchema, ProcessorAgreementSchema, type DataSubjectRequest, type ProcessingRecord, type ProcessorAgreement } from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../../composables/useClubAdmin'
import { localDateKey } from '../../../utils/memberDates'
import { dueState, isOpen, openFirst, REQUEST_KINDS } from '../../../utils/privacy'

// Plan 062, PR 5: zuerst die offenen Anfragen mit Frist, darunter Regeln und Nachweise.
const { api, organizationTimezone, canManage, clubId } = await useClubAdmin()

const requests = ref<DataSubjectRequest[]>([])
const records = ref<ProcessingRecord[]>([])
const agreements = ref<ProcessorAgreement[]>([])
const loading = ref(true)
const loadError = ref('')
const { ready } = useScopedLoad(() => clubId.value, async (id, isLatest) => {
  requests.value = []
  records.value = []
  agreements.value = []
  loadError.value = ''
  if (!id) { loading.value = false; return }
  loading.value = true
  try {
    const [loadedRequests, loadedRecords, loadedAgreements] = await Promise.all([
      api.request(`/v1/organizations/${id}/data-subject-requests`, {}, DataSubjectRequestSchema.array()),
      // Nur fuer den Hinweis in der Liste: ohne ihn bleibt die Seite benutzbar.
      api.request(`/v1/organizations/${id}/processing-records`, {}, ProcessingRecordSchema.array()).catch(() => []),
      api.request(`/v1/organizations/${id}/processor-agreements`, {}, ProcessorAgreementSchema.array()).catch(() => []),
    ])
    if (!isLatest()) return
    requests.value = loadedRequests
    records.value = loadedRecords
    agreements.value = loadedAgreements
  } catch {
    if (isLatest()) loadError.value = 'Die Anfragen konnten nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const today = computed(() => localDateKey(new Date(), organizationTimezone.value))
const open = computed(() => openFirst(requests.value).filter(isOpen))
const done = computed(() => openFirst(requests.value).filter((request) => !isOpen(request)))

const papers = computed(() => [
  { to: 'aufbewahrung', name: 'Aufbewahrung', line: 'Wie lange etwas gespeichert bleibt', state: '' },
  { to: 'verarbeitungen', name: 'Wofür ihr Daten nutzt', line: 'Verzeichnis der Verarbeitungen', state: records.value.some((record) => !record.reviewedAt) ? 'Bitte bestätigen' : '' },
  { to: 'dienstleister', name: 'Dienstleister', line: 'Firmen, die Daten für euch verarbeiten', state: agreements.value.some((item) => item.status === 'pending' || item.status === 'expired') ? 'Vertrag fehlt' : '' },
  { to: 'protokoll', name: 'Änderungsprotokoll', line: 'Zeigt, dass niemand nachträglich etwas verändert hat', state: '' },
])
</script>

<template>
  <div>
    <PageHeader title="Einstellungen">
      Jemand möchte wissen, was ihr speichert, oder will es löschen lassen.
      <template v-if="canManage" #actions>
        <ShadcnButton class="min-h-11" @click="navigateTo('/einstellungen/datenschutz/anfragen/neu')">Anfrage eintragen</ShadcnButton>
      </template>
    </PageHeader>

    <ClubAdminGate :can-manage="canManage" :loading="loading" :error="loadError">
      <div class="grid gap-6">
        <section aria-labelledby="requests-heading">
          <h2 id="requests-heading" class="mb-3 font-display text-lg font-bold">Anfragen</h2>
          <EmptyState v-if="!open.length" class="card">Keine offene Anfrage.</EmptyState>
          <ul v-else class="card divide-y divide-border overflow-hidden">
            <li v-for="request in open" :key="request.id">
              <ListRow :title="request.subjectLabel" :detail="REQUEST_KINDS[request.kind]" :to="`/einstellungen/datenschutz/anfragen/${request.id}`">
                <template #action><span :class="dueState(request, today).isUrgent ? 'font-semibold text-warning' : 'text-muted-foreground'">{{ dueState(request, today).text }}</span></template>
              </ListRow>
            </li>
          </ul>
          <details v-if="done.length" class="mt-3">
            <summary class="focus-ring min-h-11 cursor-pointer text-sm font-semibold">Erledigte Anfragen ({{ done.length }})</summary>
            <ul class="card mt-2 divide-y divide-border overflow-hidden">
              <li v-for="request in done" :key="request.id">
                <ListRow :title="request.subjectLabel" :detail="REQUEST_KINDS[request.kind]" :to="`/einstellungen/datenschutz/anfragen/${request.id}`">
                  <template #action><span class="text-muted-foreground">{{ dueState(request, today).text }}</span></template>
                </ListRow>
              </li>
            </ul>
          </details>
        </section>

        <section aria-labelledby="papers-heading">
          <h2 id="papers-heading" class="mb-3 font-display text-lg font-bold">Regeln und Nachweise</h2>
          <ul class="card divide-y divide-border overflow-hidden">
            <li v-for="paper in papers" :key="paper.to">
              <ListRow :title="paper.name" :detail="paper.line" :to="`/einstellungen/datenschutz/${paper.to}`">
                <template #action><span class="font-semibold text-warning">{{ paper.state }}</span></template>
              </ListRow>
            </li>
          </ul>
        </section>
      </div>
    </ClubAdminGate>
  </div>
</template>
