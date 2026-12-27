<script setup lang="ts">
import { UuidSchema } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { entryBody, entryErrorText, type EntryForm, type EntryGroup, type EntryKind } from '../utils/calendarEntry'

// Ein Spiel oder Termin anlegen (entryId: null) oder aendern. Nur beim Aendern gibt es das Ergebnis.
const props = defineProps<{ kind: EntryKind; initial: EntryForm; groups: readonly EntryGroup[]; organizationId: string; entryId: string | null }>()

const api = useApiClient()
const form = reactive({ ...props.initial })
// Gilt fuer dieses Formular: zweimal Tippen oder ein zweiter Versuch legt nichts doppelt an.
const key = crypto.randomUUID()
const saving = ref(false)
const error = ref('')

// Beim Wechsel zwischen Spiel und Termin passt die Gruppe vielleicht nicht mehr.
watch(() => props.groups, (groups) => {
  if (!groups.some((group) => group.value === form.group)) form.group = groups[0]?.value ?? ''
}, { immediate: true })

const path = computed(() => (props.kind === 'spiel' ? 'fixtures' : 'club-events'))
const halfScore = computed(() => (form.ownScore === '') !== (form.opponentScore === ''))
// Mit Datum, oder solange schon ein Ergebnis dasteht: ein geloeschtes Datum verwirft es nicht.
const showsScore = computed(() => props.kind === 'spiel' && props.entryId !== null && Boolean(form.date || form.ownScore !== '' || form.opponentScore !== ''))
const isComplete = computed(() => Boolean(form.group && form.name.trim() && (props.kind === 'spiel' || form.date)) && !halfScore.value)

async function save() {
  saving.value = true
  error.value = ''
  try {
    const body = entryBody(props.kind, form)
    const saved = props.entryId
      ? await api.request(`/v1/${path.value}/${props.entryId}`, { method: 'PATCH', body }, z.object({ id: UuidSchema }))
      : await api.request(`/v1/organizations/${props.organizationId}/${path.value}`, { method: 'POST', body, headers: { 'idempotency-key': key } }, z.object({ id: UuidSchema }))
    await navigateTo(`/kalender/${props.kind}/${saved.id}`, { replace: true })
  } catch (failure) {
    error.value = entryErrorText(failure)
  } finally {
    saving.value = false
  }
}

const fieldClass = 'focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm'
const sides = [{ value: 'home', label: 'Zuhause' }, { value: 'away', label: 'Auswärts' }] as const
</script>

<template>
  <form class="card grid gap-4 p-6 [&_[data-slot=input-group]]:h-11" @submit.prevent="save">
    <label><span class="mb-1 block text-sm font-semibold">Für</span>
      <Select v-model="form.group">
        <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem v-for="group in groups" :key="group.value" :value="group.value">{{ group.label }}</SelectItem></SelectContent>
      </Select>
    </label>
    <UiInput v-model="form.name" :label="kind === 'spiel' ? 'Gegner' : 'Was findet statt?'" required maxlength="200" autocomplete="off" />
    <div v-if="kind === 'spiel'" class="flex gap-2" role="group" aria-label="Spielort">
      <button v-for="side in sides" :key="side.value" type="button" class="focus-ring min-h-11 rounded-xl border px-4 text-sm font-semibold" :class="form.side === side.value ? 'border-primary bg-primary text-white' : 'border-input bg-card text-ink'" :aria-pressed="form.side === side.value" @click="form.side = side.value">{{ side.label }}</button>
    </div>
    <UiInput v-model="form.place" label="Ort" maxlength="200" autocomplete="off" />
    <div class="grid gap-4 sm:grid-cols-2">
      <label><span class="mb-1 block text-sm font-semibold">{{ kind === 'spiel' ? 'Datum, falls bekannt' : 'Datum' }}</span>
        <input v-model="form.date" type="date" :required="kind === 'termin'" :class="fieldClass" />
      </label>
      <label><span class="mb-1 block text-sm font-semibold">Uhrzeit, falls bekannt</span>
        <input v-model="form.time" type="time" :class="fieldClass" />
      </label>
      <label v-if="kind === 'termin'"><span class="mb-1 block text-sm font-semibold">Letzter Tag, falls mehrere</span>
        <input v-model="form.lastDate" type="date" :min="form.date" :class="fieldClass" />
      </label>
    </div>
    <fieldset v-if="showsScore" class="grid grid-cols-2 gap-4">
      <legend class="mb-1 text-sm font-semibold">Ergebnis, falls gespielt</legend>
      <label><span class="mb-1 block text-xs text-muted-foreground">{{ form.side ? 'Wir' : 'Heim' }}</span><input v-model="form.ownScore" type="number" min="0" max="999" inputmode="numeric" :class="fieldClass" /></label>
      <label><span class="mb-1 block text-xs text-muted-foreground">{{ form.side ? 'Gegner' : 'Gast' }}</span><input v-model="form.opponentScore" type="number" min="0" max="999" inputmode="numeric" :class="fieldClass" /></label>
      <p v-if="halfScore" class="col-span-2 text-sm text-warning">Trage beide Tore ein oder keines.</p>
    </fieldset>
    <slot />
    <p class="text-xs text-muted-foreground">Alle Mitglieder eures Vereins sehen den Eintrag.</p>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <div class="flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="saving || !isComplete">{{ saving ? 'Wird gespeichert …' : entryId ? 'Speichern' : 'Eintragen' }}</ShadcnButton>
    </div>
  </form>
</template>
