<script setup lang="ts">
import type { PlayerboardVeoMatch } from '@vereinsfunk/contracts'
import { matchDayLabel, scoreLabel } from '../utils/playerboardVeo'

// Spielauswahl der Spielseite: sie ist zugleich deren Ueberschrift, Gegner und Tag stehen gross darin.
const props = defineProps<{ matches: readonly PlayerboardVeoMatch[]; timezone: string }>()
const fixtureId = defineModel<string | null>({ required: true })
// Ein Spiel ausserhalb der Liste (andere Mannschaft gewaehlt) zeigt den Platzhalter.
const model = computed({
  get: () => fixtureId.value ?? '',
  set: (value: string) => { fixtureId.value = value || null },
})
const selected = computed(() => props.matches.find((match) => match.fixtureId === fixtureId.value))
const opponent = (match: PlayerboardVeoMatch) => match.opponentName ?? 'unbekannt'
</script>

<template>
  <Select v-model="model">
    <SelectTrigger
      :aria-label="selected ? `Spiel auswählen, gewählt: gegen ${opponent(selected)}, ${matchDayLabel(selected, timezone)}` : 'Spiel auswählen'"
      class="min-h-20 min-w-0 rounded-2xl bg-card px-4 py-3 sm:px-5"
    >
      <span>
        <span class="block font-display text-xl leading-tight font-extrabold tracking-[-.03em] whitespace-normal text-ink sm:text-3xl">{{ selected ? `gegen ${opponent(selected)}` : 'Spiel auswählen' }}</span>
        <span v-if="selected" class="mt-1 block text-sm font-semibold whitespace-normal text-muted-foreground sm:text-base">{{ matchDayLabel(selected, timezone) }}</span>
      </span>
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="match in matches" :key="match.fixtureId" :value="match.fixtureId" :text-value="opponent(match)">
        <span class="block text-base font-bold text-ink">{{ opponent(match) }}</span>
        <span class="block text-muted-foreground">{{ matchDayLabel(match, timezone) }} · {{ scoreLabel(match) }}</span>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
