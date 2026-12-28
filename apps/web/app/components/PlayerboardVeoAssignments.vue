<script setup lang="ts">
import type { PlayerboardPlayer, PlayerboardVeoMatch } from '@vereinsfunk/contracts'
import { playerboardErrorMessage } from '../utils/playerboardErrors'
import { assignablePlayers, playerLabel } from '../utils/playerboardRanking'
import { openJerseys } from '../utils/playerboardVeo'

// Plan 063, Paket 3: Rueckennummern eines Veo-Spiels dem Kader zuordnen (vorher Teil der Spielkarte,
// Paket 053). Die Wahl gilt als manuell und uebersteht jeden weiteren Abgleich.
// onAssigned ist ein Funktions-Prop und kein emit: beim Wechsel des Spiels waehrend des Speicherns ist
// die Komponente abgebaut, und ein emit verfiele -- die Seite lued dann nicht nach.
const props = defineProps<{ fixtureId: string; players: PlayerboardVeoMatch['players']; roster: PlayerboardPlayer[]; onAssigned: () => void }>()

const { assign } = usePlayerboardVeo()
const applyToOthers = ref(true)
const savingJersey = ref<number | null>(null)
const message = ref('')
const errorMessage = ref('')

const rows = computed(() => [...props.players].sort((a, b) => a.jerseyNumber - b.jerseyNumber))
const assigned = computed(() => new Map(props.players.map((player) => [player.jerseyNumber, player.playerId])))
const openCount = computed(() => openJerseys([{ fixtureId: props.fixtureId, players: props.players }]).count)
// Nur der Anfangszustand: beim Zuordnen der letzten Nummer soll der Block nicht zuklappen.
const startsOpen = openCount.value > 0

/** Speichert die Wahl fuer eine Rueckennummer und meldet, wie viele Spiele sich geaendert haben. */
async function choose(jerseyNumber: number, select: HTMLSelectElement) {
  const value = select.value
  savingJersey.value = jerseyNumber
  message.value = ''
  errorMessage.value = ''
  try {
    const playerId = value || null
    const result = await assign({ fixtureId: props.fixtureId, jerseyNumber, playerId, applyToUnassigned: applyToOthers.value && playerId !== null })
    message.value = result.changed > 1 ? `Gespeichert, in ${result.changed} Spielen übernommen.` : 'Gespeichert.'
    props.onAssigned()
  } catch (error) {
    // Ohne Zuruecksetzen zeigte die Auswahl weiter die nicht gespeicherte Wahl -- die Zuordnung
    // selbst hat sich nicht geaendert, also patcht Vue das Element nicht.
    select.value = assigned.value.get(jerseyNumber) ?? ''
    errorMessage.value = playerboardErrorMessage(error, 'Die Zuordnung konnte nicht gespeichert werden.')
  } finally {
    savingJersey.value = null
  }
}
</script>

<template>
  <details class="card px-4 py-1" :open="startsOpen">
    <summary class="focus-ring flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-semibold text-ink">
      Rückennummern zuordnen<span v-if="openCount" class="ml-2 font-normal text-warning">{{ openCount }} offen</span>
    </summary>
    <label class="flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
      <input v-model="applyToOthers" type="checkbox" class="h-4 w-4 shrink-0 accent-primary" />
      Neue Zuordnung auch in anderen Spielen übernehmen, in denen die Nummer noch offen ist
    </label>
    <ul class="grid gap-x-6 sm:grid-cols-2">
      <li v-for="row in rows" :key="row.jerseyNumber">
        <label class="flex min-h-12 items-center gap-3 border-t border-border py-1">
          <span class="w-8 shrink-0 text-sm font-bold tabular-nums text-ink">#{{ row.jerseyNumber }}</span>
          <span class="sr-only">Spieler für Rückennummer {{ row.jerseyNumber }}</span>
          <select
            class="focus-ring h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm text-ink"
            :value="row.playerId ?? ''"
            :disabled="savingJersey !== null"
            @change="choose(row.jerseyNumber, $event.target as HTMLSelectElement)"
          >
            <option value="">Nicht zugeordnet</option>
            <option v-for="player in assignablePlayers(roster, row.playerId)" :key="player.id" :value="player.id">{{ playerLabel(player) }}</option>
          </select>
        </label>
      </li>
    </ul>
    <p v-if="message" class="py-2 text-xs text-success" role="status">{{ message }}</p>
    <p v-if="errorMessage" class="py-2 text-xs text-warning" role="alert">{{ errorMessage }}</p>
  </details>
</template>
