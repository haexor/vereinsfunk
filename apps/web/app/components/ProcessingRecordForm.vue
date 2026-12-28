<script setup lang="ts">
import type { CreateProcessingRecordRequest, ProcessingRecord } from '@vereinsfunk/contracts'

// Anlegen und Bearbeiten einer Verarbeitung sind dieselben Felder.
const props = defineProps<{ record?: ProcessingRecord; busy: boolean }>()
const emit = defineEmits<{ save: [body: CreateProcessingRecordRequest]; cancel: [] }>()

const form = reactive({
  purpose: props.record?.purpose ?? '',
  legalBasis: props.record?.legalBasis ?? '',
  dataCategories: props.record?.dataCategories.join(', ') ?? '',
  subjectCategories: props.record?.subjectCategories.join(', ') ?? '',
  recipients: props.record?.recipients.join(', ') ?? '',
  thirdCountryTransfer: props.record?.thirdCountryTransfer ?? false,
  transferSafeguard: props.record?.transferSafeguard ?? '',
  retentionNote: props.record?.retentionNote ?? '',
})

const list = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean)
const save = () => emit('save', {
  purpose: form.purpose,
  legalBasis: form.legalBasis,
  dataCategories: list(form.dataCategories),
  subjectCategories: list(form.subjectCategories),
  recipients: list(form.recipients),
  thirdCountryTransfer: form.thirdCountryTransfer,
  transferSafeguard: form.thirdCountryTransfer ? (form.transferSafeguard.trim() || null) : null,
  retentionNote: form.retentionNote,
})

const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
</script>

<template>
  <form class="grid gap-4" @submit.prevent="save">
    <label class="text-sm font-bold">Zweck<input v-model="form.purpose" required maxlength="300" :class="field" /></label>
    <label class="text-sm font-bold">Rechtsgrundlage<textarea v-model="form.legalBasis" required maxlength="1000" rows="2" :class="field" /></label>
    <label class="text-sm font-bold">Welche Daten (mit Komma getrennt)<input v-model="form.dataCategories" :class="field" /></label>
    <label class="text-sm font-bold">Wessen Daten (mit Komma getrennt)<input v-model="form.subjectCategories" :class="field" /></label>
    <label class="text-sm font-bold">Wer sie bekommt (mit Komma getrennt)<input v-model="form.recipients" :class="field" /></label>
    <label class="flex min-h-11 items-center gap-3 text-sm font-bold"><input v-model="form.thirdCountryTransfer" type="checkbox" class="h-5 w-5" /> Daten gehen in Länder außerhalb der EU</label>
    <label v-if="form.thirdCountryTransfer" class="text-sm font-bold">Wodurch sie dort geschützt sind<input v-model="form.transferSafeguard" required :class="field" /></label>
    <label class="text-sm font-bold">Wie lange sie bleiben<input v-model="form.retentionNote" required :class="field" /></label>
    <div class="flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="busy">Speichern</ShadcnButton>
      <ShadcnButton type="button" variant="ghost" class="min-h-11" @click="emit('cancel')">Abbrechen</ShadcnButton>
    </div>
  </form>
</template>
