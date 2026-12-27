<script setup lang="ts">
import { z } from 'zod'
import { ProcessorAgreementSchema, type ProcessorAgreement, type ProcessorAgreementStatus } from '@vereinsfunk/contracts'

const DocumentUrlSchema = z.object({ signedUrl: z.url() })

const props = defineProps<{ organizationId: string | null }>()
const api = useApiClient()
const agreements = ref<ProcessorAgreement[]>([])
const loading = ref(false)
const actionError = ref('')
const AGREEMENT_STATUS_LABELS: Record<ProcessorAgreementStatus, string> = { pending: 'Vertrag fehlt', active: 'In Ordnung', expired: 'Abgelaufen', terminated: 'Beendet' }
const AGREEMENT_STATUS_OPTIONS: ProcessorAgreementStatus[] = ['pending', 'active', 'expired', 'terminated']
const agreementForm = reactive({ processorName: '', purpose: '', signedAt: '', validUntil: '', status: 'pending' as ProcessorAgreementStatus, file: null as File | null })
const adding = ref(false)
const creatingAgreement = ref(false)
const changingAgreementId = ref<string | null>(null)
const viewingAgreementId = ref<string | null>(null)
// file=null leert nur den Zustand; ohne Zuruecksetzen des Elements zeigte das Feld weiter den
// Namen der bereits hochgeladenen Datei.
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString('de-DE') : 'nicht angegeben'
}
function resetForm() {
  Object.assign(agreementForm, { processorName: '', purpose: '', signedAt: '', validUntil: '', status: 'pending', file: null })
  if (fileInput.value) fileInput.value.value = ''
}
// Bei einem Vereinswechsel weder die Liste noch ein halb ausgefuelltes Formular des vorherigen
// Vereins stehen lassen; eine spaete Antwort fuer ihn verfaellt.
useScopedLoad(() => props.organizationId, async (organizationId, isLatest) => {
  agreements.value = []
  actionError.value = ''
  adding.value = false
  resetForm()
  if (!organizationId) { loading.value = false; return }
  loading.value = true
  try {
    const loaded = await api.request(`/v1/organizations/${organizationId}/processor-agreements`, {}, ProcessorAgreementSchema.array())
    if (isLatest()) agreements.value = loaded
  } catch {
    if (isLatest()) actionError.value = 'Die Auftragsverarbeiter konnten nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
async function createAgreement() {
  const organizationId = props.organizationId
  if (!organizationId) return
  creatingAgreement.value = true
  actionError.value = ''
  try {
    const file = agreementForm.file
    let body: FormData | Record<string, unknown>
    if (file) {
      const form = new FormData()
      form.set('processorName', agreementForm.processorName)
      form.set('purpose', agreementForm.purpose)
      if (agreementForm.signedAt) form.set('signedAt', agreementForm.signedAt)
      if (agreementForm.validUntil) form.set('validUntil', agreementForm.validUntil)
      form.set('status', agreementForm.status)
      form.set('file', file)
      body = form
    } else {
      body = {
        processorName: agreementForm.processorName, purpose: agreementForm.purpose,
        signedAt: agreementForm.signedAt || undefined, validUntil: agreementForm.validUntil || undefined,
        status: agreementForm.status,
      }
    }
    const agreement = await api.request(`/v1/organizations/${organizationId}/processor-agreements`, { method: 'POST', body }, ProcessorAgreementSchema)
    if (props.organizationId !== organizationId) return
    agreements.value = [...agreements.value, agreement]
    resetForm()
    adding.value = false
  } catch {
    actionError.value = 'Die Vereinbarung konnte nicht angelegt werden.'
  } finally {
    creatingAgreement.value = false
  }
}
async function changeAgreementStatus(agreement: ProcessorAgreement, status: ProcessorAgreementStatus) {
  if (status === agreement.status) return
  changingAgreementId.value = agreement.id
  actionError.value = ''
  try {
    const updated = await api.request(`/v1/processor-agreements/${agreement.id}`, { method: 'PATCH', body: { status } }, ProcessorAgreementSchema)
    agreements.value = agreements.value.map((item) => item.id === updated.id ? updated : item)
  } catch {
    actionError.value = 'Der Status konnte nicht geändert werden.'
  } finally {
    changingAgreementId.value = null
  }
}
async function viewAgreementDocument(agreement: ProcessorAgreement) {
  viewingAgreementId.value = agreement.id
  actionError.value = ''
  try {
    const response = await api.request(`/v1/processor-agreements/${agreement.id}/document-url`, {}, DocumentUrlSchema)
    window.open(response.signedUrl, '_blank', 'noopener')
  } catch {
    actionError.value = 'Das Dokument konnte nicht geöffnet werden.'
  } finally {
    viewingAgreementId.value = null
  }
}
</script>

<template>
  <section class="grid gap-4">
    <p v-if="actionError" role="alert" class="text-sm text-destructive">{{ actionError }}</p>
    <p v-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <ul v-else-if="agreements.length" class="card divide-y divide-border">
      <li v-for="agreement in agreements" :key="agreement.id" class="p-6">
        <h2 class="font-display text-lg font-bold">{{ agreement.processorName }}</h2>
        <p class="mt-1 text-sm">{{ agreement.purpose }}</p>
        <p class="mt-1 text-sm text-muted-foreground">Unterzeichnet: {{ formatDate(agreement.signedAt) }} · Gültig bis: {{ formatDate(agreement.validUntil) }}</p>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <Select :model-value="agreement.status" :disabled="changingAgreementId === agreement.id" @update:model-value="(value: unknown) => changeAgreementStatus(agreement, value as typeof agreement.status)">
            <SelectTrigger :aria-label="`Stand des Vertrags mit ${agreement.processorName}`" class="min-h-11 w-auto rounded-xl px-3 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem v-for="option in AGREEMENT_STATUS_OPTIONS" :key="option" :value="option">{{ AGREEMENT_STATUS_LABELS[option] }}</SelectItem></SelectContent>
          </Select>
          <ShadcnButton v-if="agreement.hasDocument" variant="outline" class="min-h-11" :disabled="viewingAgreementId === agreement.id" @click="viewAgreementDocument(agreement)">Vertrag ansehen</ShadcnButton>
          <span v-else class="text-sm text-muted-foreground">Kein Vertrag hinterlegt</span>
        </div>
      </li>
    </ul>
    <EmptyState v-else class="card">Noch kein Dienstleister eingetragen.</EmptyState>
    <ShadcnButton v-if="!adding" variant="outline" class="min-h-11 justify-self-start" @click="adding = true">Dienstleister hinzufügen</ShadcnButton>
    <form v-show="adding" class="card grid gap-4 p-6" @submit.prevent="createAgreement">
      <label class="text-sm font-bold">Name<input v-model="agreementForm.processorName" required maxlength="200" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal" /></label>
      <label class="text-sm font-bold">Wofür<input v-model="agreementForm.purpose" required maxlength="300" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal" /></label>
      <label class="text-sm font-bold">Unterzeichnet am<input v-model="agreementForm.signedAt" type="date" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal" /></label>
      <label class="text-sm font-bold">Gültig bis<input v-model="agreementForm.validUntil" type="date" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal" /></label>
      <label class="text-sm font-bold">Stand
        <Select v-model="agreementForm.status">
          <SelectTrigger class="mt-1 min-h-11 rounded-xl px-3 text-sm font-normal"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="option in AGREEMENT_STATUS_OPTIONS" :key="option" :value="option">{{ AGREEMENT_STATUS_LABELS[option] }}</SelectItem></SelectContent>
        </Select>
      </label>
      <label class="text-sm font-bold">Vertrag als PDF oder Word-Datei<input ref="fileInput" type="file" accept=".pdf,.docx" class="focus-ring mt-1 block min-h-11 w-full text-sm font-normal" @change="agreementForm.file = ($event.target as HTMLInputElement).files?.[0] ?? null" /></label>
      <div class="flex flex-wrap gap-2">
        <ShadcnButton type="submit" class="min-h-11" :disabled="creatingAgreement">Speichern</ShadcnButton>
        <ShadcnButton type="button" variant="ghost" class="min-h-11" @click="adding = false">Abbrechen</ShadcnButton>
      </div>
    </form>
  </section>
</template>
