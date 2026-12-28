<script setup lang="ts">
defineProps<{ saving: boolean }>()
const draft = defineModel<{ rawMediaDays: number; derivativeEnabled: boolean; derivativeDays: number; auditEventDays: number; consentEvidenceYears: number; statusEventDays: number }>('draft', { required: true })
const emit = defineEmits<{ save: [] }>()

const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
const hint = 'mt-1 block font-normal text-muted-foreground'
</script>

<template>
  <form class="card grid gap-5 p-6" @submit.prevent="emit('save')">
    <h2 class="font-display text-lg font-bold">Wie lange etwas bleibt</h2>
    <label class="text-sm font-bold">Hochgeladene Fotos und Videos, in Tagen
      <input v-model.number="draft.rawMediaDays" type="number" min="7" max="730" required :class="field" />
      <span :class="hint">7 bis 730.</span>
    </label>
    <label class="text-sm font-bold">Nachweise zu Einwilligungen, in Jahren
      <input v-model.number="draft.consentEvidenceYears" type="number" min="1" max="30" required :class="field" />
      <span :class="hint">1 bis 30, gerechnet ab dem Ende der Einwilligung.</span>
    </label>
    <label class="text-sm font-bold">Änderungsprotokoll, in Tagen
      <input v-model.number="draft.auditEventDays" type="number" min="365" max="3650" required :class="field" />
      <span :class="hint">365 bis 3650. Einträge zu Einwilligungen folgen der Nachweisfrist.</span>
    </label>
    <label class="text-sm font-bold">Verlauf der Beiträge, in Tagen
      <input v-model.number="draft.statusEventDays" type="number" min="90" max="3650" required :class="field" />
      <span :class="hint">90 bis 3650. Braucht die Auswertung für Durchlaufzeiten.</span>
    </label>
    <div>
      <label class="flex min-h-11 items-center gap-3 text-sm font-bold"><input v-model="draft.derivativeEnabled" type="checkbox" class="h-5 w-5" /> Auch zugeschnittene Fassungen löschen</label>
      <span class="block text-sm text-muted-foreground">Veröffentlichte Beiträge verwenden sie weiter. Deshalb ist das aus, bis ihr es einschaltet.</span>
      <label v-if="draft.derivativeEnabled" class="mt-3 block text-sm font-bold">Nach wie vielen Tagen
        <input v-model.number="draft.derivativeDays" type="number" min="30" max="3650" required :class="field" />
      </label>
    </div>
    <ShadcnButton type="submit" class="min-h-11 justify-self-start" :disabled="saving">Speichern</ShadcnButton>
  </form>
</template>
