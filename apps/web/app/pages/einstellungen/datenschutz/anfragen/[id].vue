<script setup lang="ts">
import {
  DataSubjectEraseResponseSchema,
  DataSubjectExportResponseSchema,
  DataSubjectRequestSchema,
  type DataSubjectEraseResponse,
  type DataSubjectExportResponse,
  type DataSubjectRequest,
  type DataSubjectRequestStatus,
  type UpdateDataSubjectRequestRequest,
} from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../../../composables/useClubAdmin'
import { localDateKey } from '../../../../utils/memberDates'
import { dueDate, dueState, erasureNote, extensionChange, germanDate, isOpen, nextStep, REQUEST_KINDS, REQUEST_STATUS, withDraftNote } from '../../../../utils/privacy'

// Plan 062, PR 5: eine Anfrage mit dem naechsten Schritt fuer ihre Art.
const route = useRoute()
const { api, organizationTimezone, canManage, clubId } = await useClubAdmin()

const request = ref<DataSubjectRequest | null>(null)
const loading = ref(true)
const loadError = ref('')
const errorMessage = ref('')
const message = ref('')
const busy = ref(false)
const exported = ref<DataSubjectExportResponse | null>(null)
const erased = ref<DataSubjectEraseResponse | null>(null)
const note = ref('')
const extend = reactive({ until: '', reason: '' })

function show(value: DataSubjectRequest | null) {
  request.value = value
  note.value = value?.resolutionNote ?? ''
  extend.until = value?.extendedUntil ?? ''
  extend.reason = value?.extensionReason ?? ''
}

// Keine Route fuer eine einzelne Anfrage: die Liste laden und darin suchen. Der Schluessel enthaelt
// die Anfrage, damit Ergebnisse nie zur vorigen gehoeren.
const { ready } = useScopedLoad(() => (clubId.value ? `${clubId.value}/${String(route.params.id)}` : null), async (key, isLatest) => {
  show(null)
  exported.value = null
  erased.value = null
  errorMessage.value = ''
  message.value = ''
  loadError.value = ''
  if (!key) { loading.value = false; return }
  loading.value = true
  try {
    const [organization, id] = key.split('/')
    const list = await api.request(`/v1/organizations/${organization}/data-subject-requests`, {}, DataSubjectRequestSchema.array())
    if (isLatest()) show(list.find((item) => item.id === id) ?? null)
  } catch {
    if (isLatest()) loadError.value = 'Die Anfrage konnte nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const today = computed(() => localDateKey(new Date(), organizationTimezone.value))
const step = computed(() => (request.value ? nextStep(request.value) : null))

/** Fuehrt eine Aktion fuer genau diese Anfrage aus; nach einem Wechsel verfaellt das Ergebnis. */
async function run(action: (current: DataSubjectRequest, isCurrent: () => boolean) => Promise<void>, failure: string) {
  const current = request.value
  if (!current) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  const isCurrent = () => request.value?.id === current.id
  try {
    await action(current, isCurrent)
  } catch {
    if (isCurrent()) errorMessage.value = failure
  } finally {
    busy.value = false
  }
}

const update = (body: UpdateDataSubjectRequestRequest, done: string) => run(async (current, isCurrent) => {
  const updated = await api.request(`/v1/data-subject-requests/${current.id}`, { method: 'PATCH', body: withDraftNote(body, note.value, current.resolutionNote) }, DataSubjectRequestSchema)
  if (!isCurrent()) return
  const draft = { ...extend }
  const unsavedExtension = draft.until !== (current.extendedUntil ?? '') || draft.reason !== (current.extensionReason ?? '')
  show(updated)
  if (body.extendedUntil === undefined && unsavedExtension) Object.assign(extend, draft)
  message.value = done
}, 'Die Änderung konnte nicht gespeichert werden.')

const exportPerson = () => run(async (current, isCurrent) => {
  const result = await api.request(`/v1/data-subjects/${current.directoryPersonId}/export`, {}, DataSubjectExportResponseSchema)
  if (isCurrent()) exported.value = result
}, 'Die Datei konnte nicht erzeugt werden.')

async function erasePerson() {
  if (!(await confirmAction({ title: `Daten von „${request.value?.subjectLabel}“ löschen?`, description: 'Eintrag, E-Mail-Adresse und Gesichtszuordnung werden gelöscht. Das lässt sich nicht zurücknehmen.', action: 'Löschen' }))) return
  await run(async (current, isCurrent) => {
    const result = await api.request(`/v1/data-subjects/${current.directoryPersonId}/erase`, { method: 'POST' }, DataSubjectEraseResponseSchema)
    if (!isCurrent()) return
    erased.value = result
    // Die Loeschung ist passiert: scheitert nur das Festhalten, ist sie nicht fehlgeschlagen.
    try {
      const updated = await api.request(`/v1/data-subject-requests/${current.id}`, { method: 'PATCH', body: { resolutionNote: erasureNote(note.value, result.retained, today.value) } }, DataSubjectRequestSchema)
      if (isCurrent()) show(updated)
    } catch {
      if (isCurrent()) errorMessage.value = 'Gelöscht wurde, die Notiz dazu konnte aber nicht gespeichert werden.'
    }
  }, 'Die Löschung konnte nicht ausgeführt werden.')
}

function saveExtension() {
  const change = extensionChange(extend, request.value?.extendedUntil ?? null)
  if (!change) {
    errorMessage.value = 'Bitte das neue Datum eintragen.'
    return
  }
  void update(change, change.extendedUntil ? 'Frist verlängert.' : 'Verlängerung zurückgenommen.')
}

const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
</script>

<template>
  <div>
    <PageHeader :title="request ? `${REQUEST_KINDS[request.kind]}: ${request.subjectLabel}` : 'Anfrage'" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">
      <template v-if="request">
        Eingegangen am {{ germanDate(request.receivedAt) }}<template v-if="isOpen(request)">, Antwort bis {{ germanDate(dueDate(request)) }} ({{ dueState(request, today).text }})</template>
      </template>
    </PageHeader>

    <ClubAdminGate :can-manage="canManage" :loading="loading" :error="loadError">
      <EmptyState v-if="!request || !step" class="card">Diese Anfrage gibt es nicht.</EmptyState>
      <div v-else class="grid max-w-3xl gap-5">
        <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
        <p v-if="message" role="status" class="text-sm text-success">{{ message }}</p>

        <section class="card p-6" aria-labelledby="step-heading">
          <template v-if="!isOpen(request)">
            <h2 id="step-heading" class="font-display text-lg font-bold">{{ REQUEST_STATUS[request.status] }}</h2>
            <ShadcnButton variant="outline" class="mt-4 min-h-11" :disabled="busy" @click="update({ status: 'open' }, 'Wieder offen.')">Wieder öffnen</ShadcnButton>
          </template>
          <template v-else>
            <h2 id="step-heading" class="font-display text-lg font-bold">{{ erased ? 'Daten sind gelöscht' : exported ? 'Die Datei ist fertig' : step.head }}</h2>
            <p class="mt-1 text-sm text-muted-foreground">{{ erased ? 'Sagt der Person Bescheid. Danach ist die Anfrage erledigt.' : exported ? 'Schickt sie der Person. Danach ist die Anfrage erledigt.' : step.text }}</p>
            <p v-if="exported" class="mt-3 text-sm"><a :href="exported.signedUrl" target="_blank" rel="noopener" class="focus-ring font-semibold underline">Datei herunterladen</a> (Link gültig bis {{ new Date(exported.expiresAt).toLocaleTimeString('de-DE') }})</p>
            <div v-if="erased?.retained.length" class="mt-3 text-sm">
              <p class="font-semibold">Aufbewahrt bleibt:</p>
              <ul class="list-disc pl-5"><li v-for="item in erased.retained" :key="item.category">{{ item.category }}: {{ item.reason }}</li></ul>
            </div>
            <div class="mt-4 flex flex-wrap gap-2">
              <ShadcnButton v-if="step.action === 'export'" :variant="exported ? 'ghost' : 'default'" class="min-h-11" :disabled="busy" @click="exportPerson">{{ exported ? 'Datei neu erzeugen' : 'Datei erzeugen' }}</ShadcnButton>
              <ShadcnButton v-if="step.action === 'erase' && !erased" variant="destructive" class="min-h-11" :disabled="busy" @click="erasePerson">Prüfen und löschen</ShadcnButton>
              <ShadcnButton :variant="step.action === 'manual' || exported || erased ? 'default' : 'ghost'" class="min-h-11" :disabled="busy" @click="update({ status: 'completed' }, 'Die Anfrage ist erledigt.')">Als erledigt markieren</ShadcnButton>
              <ShadcnButton v-if="request.directoryPersonId && !erased" variant="outline" class="min-h-11" @click="navigateTo(`/personen/${request.directoryPersonId}`)">Zur Person</ShadcnButton>
            </div>
          </template>
        </section>

        <details class="card p-6">
          <summary class="focus-ring min-h-11 cursor-pointer font-display text-lg font-bold">Mehr</summary>
          <div class="mt-4 grid gap-6">
            <form v-if="isOpen(request)" class="grid gap-3" @submit.prevent="saveExtension">
              <label class="text-sm font-bold">Frist verlängern bis<input v-model="extend.until" type="date" :class="field" /></label>
              <label class="text-sm font-bold">Warum<input v-model="extend.reason" maxlength="500" :class="field" /></label>
              <ShadcnButton type="submit" variant="outline" class="min-h-11 justify-self-start" :disabled="busy">Frist speichern</ShadcnButton>
            </form>
            <form class="grid gap-3" @submit.prevent="update({ resolutionNote: note.trim() || null }, 'Notiz gespeichert.')">
              <label class="text-sm font-bold">Notiz<textarea v-model="note" rows="3" maxlength="2000" :class="field" /></label>
              <ShadcnButton type="submit" variant="outline" class="min-h-11 justify-self-start" :disabled="busy">Notiz speichern</ShadcnButton>
            </form>
            <div v-if="isOpen(request)" class="flex flex-wrap gap-2">
              <ShadcnButton v-for="status in (['open', 'in_progress', 'partially_completed', 'rejected'] as DataSubjectRequestStatus[]).filter((item) => item !== request!.status)" :key="status" variant="outline" class="min-h-11" :disabled="busy" @click="update({ status }, 'Gespeichert.')">{{ REQUEST_STATUS[status] }}</ShadcnButton>
            </div>
          </div>
        </details>
      </div>
    </ClubAdminGate>
  </div>
</template>
