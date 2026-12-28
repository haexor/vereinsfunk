<script setup lang="ts">
import { localDateKey } from '../../utils/memberDates'
import { playerboardErrorMessage } from '../../utils/playerboardErrors'
import {
  rankingRange,
  type RankingListItem,
  type RankingPeriodKind,
} from '../../utils/playerboardRanking'

// Paket 052, PR 4; Plan 063: Einstieg in PlayerBoard ist die Rangliste der gewaehlten Mannschaft fuer Spieler und Trainer, mit Zeitraum
// (Saison, Monat, gesamt, frei). Gezaehlt werden nur abgeschlossene Trainings.
const { team, teamId, organizationId, organizationTimezone, canManage } = await usePlayerboardTeam()
const { loadSeasonFrom, loadRankingItems } = usePlayerboardRanking()

const period = ref<RankingPeriodKind>('season')
const month = ref(localDateKey(new Date(), organizationTimezone.value).slice(0, 7))
const customFrom = ref('')
const customTo = ref('')
const seasonFrom = ref<string | null>(null)
const items = ref<RankingListItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
// Meldung eines gescheiterten Saisonabrufs; leer, solange der Saisonanfang bekannt ist.
const seasonLoadError = ref('')

const periods: { kind: RankingPeriodKind; label: string }[] = [
  { kind: 'season', label: 'Saison' },
  { kind: 'month', label: 'Monat' },
  { kind: 'all', label: 'Gesamt' },
  { kind: 'custom', label: 'Eigener Zeitraum' },
]

const seasonRuns = useLatestRequest()
/** Laedt den Saisonanfang, sobald die Mannschaft feststeht. */
async function loadSeason(): Promise<boolean> {
  const isLatest = seasonRuns.begin()
  seasonFrom.value = null
  seasonLoadError.value = ''
  if (!organizationId.value || !teamId.value) return true
  try {
    const from = await loadSeasonFrom(organizationId.value, teamId.value, organizationTimezone.value)
    if (!isLatest()) return false
    seasonFrom.value = from
    return true
  } catch (error) {
    if (!isLatest()) return false
    seasonLoadError.value = playerboardErrorMessage(error, 'Die Saison konnte nicht geladen werden.')
    errorMessage.value = seasonLoadError.value
    return false
  }
}

/** Laedt die Rangliste fuer Mannschaft und Zeitraum; spaete Antworten frueherer Anfragen verfallen. */
const rankingRuns = useLatestRequest()
async function load() {
  const isLatest = rankingRuns.begin()
  errorMessage.value = ''
  if (!teamId.value) {
    items.value = []
    return
  }
  // Ohne Saisonanfang gibt es keinen Saison-Zeitraum: die Meldung bleibt stehen und die zuletzt
  // geladene Rangliste (etwa die des Monats) verschwindet, statt unter "Saison" weiterzulaufen.
  if (period.value === 'season' && seasonLoadError.value) {
    items.value = []
    errorMessage.value = seasonLoadError.value
    return
  }
  const requestedTeamId = teamId.value
  const requestedSeasonFrom = seasonFrom.value
  loading.value = true
  try {
    const range = rankingRange(period.value, {
      seasonFrom: requestedSeasonFrom,
      month: month.value,
      customFrom: customFrom.value,
      customTo: customTo.value,
    })
    const result = await loadRankingItems(requestedTeamId, range)
    if (isLatest()) items.value = result.items
  } catch (error) {
    if (isLatest())
      errorMessage.value = playerboardErrorMessage(
        error,
        'Die Rangliste konnte nicht geladen werden.',
      )
  } finally {
    if (isLatest()) loading.value = false
  }
}
if (await loadSeason()) await load()
watch(teamId, async () => {
  items.value = []
  loading.value = true
  rankingRuns.begin() // eine noch laufende Antwort der vorigen Mannschaft verfaellt
  if (await loadSeason()) await load()
})
watch([period, month, customFrom, customTo], () => {
  void load()
})

const inputClass = 'focus-ring h-11 rounded-xl border border-border bg-card px-3 text-sm text-ink'
</script>

<template>
  <div>
    <PageHeader title="Rangliste">
      <template v-if="team && canManage" #actions>
        <ShadcnButton class="min-h-11" @click="navigateTo('/playerboard/trainings/neu')">Training erfassen</ShadcnButton>
      </template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="PlayerBoard" />
    <template v-else>
      <PlayerboardPeriodPicker v-model="period" :periods="periods" :season-from="seasonFrom">
        <input
          v-if="period === 'month'"
          v-model="month"
          type="month"
          aria-label="Monat"
          :class="inputClass"
        />
        <template v-if="period === 'custom'">
          <label class="flex items-center gap-2"
            >von <input v-model="customFrom" type="date" :class="inputClass"
          /></label>
          <label class="flex items-center gap-2"
            >bis <input v-model="customTo" type="date" :class="inputClass"
          /></label>
        </template>
      </PlayerboardPeriodPicker>

      <p v-if="errorMessage" class="text-sm text-destructive">{{ errorMessage }}</p>
      <div v-else :aria-busy="loading" :class="loading ? 'opacity-60' : ''">
        <PlayerboardRankingList
          :items="items"
          empty-text="In diesem Zeitraum gibt es noch keine Punkte aus abgeschlossenen Trainings."
        />
      </div>
    </template>
  </div>
</template>
