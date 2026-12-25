<script setup lang="ts">
import type { PlayerboardVeoMatch } from '@vereinsfunk/contracts'
import { matchOptionLabel } from '../utils/playerboardVeo'

// Spielauswahl der PlayerBoard-Seiten "Spiele" und "Spielauswertung".
defineProps<{ matches: readonly PlayerboardVeoMatch[]; timezone: string }>()
const fixtureId = defineModel<string | null>({ required: true })
// Ein Spiel ausserhalb der Liste (andere Mannschaft gewaehlt) zeigt den Platzhalter.
const model = computed({
  get: () => fixtureId.value ?? '',
  set: (value: string) => { fixtureId.value = value || null },
})
</script>

<template>
  <Select v-model="model">
    <SelectTrigger aria-label="Spiel auswählen" class="h-11 w-full min-w-0 rounded-xl bg-card px-3 text-sm font-semibold sm:w-auto sm:min-w-80">
      <SelectValue placeholder="Spiel auswählen" class="truncate" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="match in matches" :key="match.fixtureId" :value="match.fixtureId">{{ matchOptionLabel(match, timezone) }}</SelectItem>
    </SelectContent>
  </Select>
</template>
