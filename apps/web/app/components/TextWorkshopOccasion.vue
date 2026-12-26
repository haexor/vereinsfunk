<script setup lang="ts">
import type { ScheduleOccasion } from '@vereinsfunk/contracts'
import { occasionFactRows, occasionSourceLabel } from '../utils/scheduleOccasion'

// Die Angaben aus dem Kalender mit ihrer Herkunft, damit sie als Angabe der Quelle erkennbar bleiben und
// nicht als eigene Eingabe (plans/019, Abschnitt 3). Der Name des Termins steht im Seitentitel.
const props = defineProps<{ occasion: ScheduleOccasion; timezone: string }>()
defineEmits<{ remove: [] }>()
const rows = computed(() => occasionFactRows(props.occasion.facts).filter((row) => row.value !== props.occasion.label))
const sourceName = computed(() => (props.occasion.kind === 'fixture' ? 'Spielplan' : 'Kalender'))
</script>

<template>
  <section class="card p-5 sm:px-7" aria-label="Termin des Beitrags">
    <dl v-if="rows.length" class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
      <template v-for="row in rows" :key="row.label"><dt class="text-muted-foreground">{{ row.label }}</dt><dd class="font-semibold">{{ row.value }}</dd></template>
    </dl>
    <p v-if="occasion.missing.length" class="mt-3 text-sm text-warning">Im {{ sourceName }} fehlt noch: {{ occasion.missing.join(', ') }}. Ergänze es unten, wenn es in den Beitrag soll.</p>
    <div class="mt-3 flex flex-wrap items-center justify-between gap-x-4">
      <p class="text-xs text-muted-foreground">{{ occasionSourceLabel(occasion, timezone) }}. Ändert sich dort etwas, muss der Beitrag erneut freigegeben werden.</p>
      <button type="button" class="focus-ring min-h-11 rounded-lg text-sm font-semibold underline underline-offset-4" @click="$emit('remove')">Ohne Termin</button>
    </div>
  </section>
</template>
