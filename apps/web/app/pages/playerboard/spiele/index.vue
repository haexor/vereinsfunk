<script setup lang="ts">
import type { PlayerboardVeoMatch } from '@vereinsfunk/contracts'
import { ChevronRight } from '@lucide/vue'
import { playerboardErrorMessage } from '../../../utils/playerboardErrors'
import { matchDayLabel, openJerseys, scoreLabel, scoreToneClass, seasonRecord } from '../../../utils/playerboardVeo'

// Plan 063, Paket 3: alle Spiele mit Veo-Werten auf einen Blick, fuer alle, die die Kennzahlen der
// Mannschaft sehen (training.view oder stats_visibility). Zugeordnet wird auf der Seite des Spiels.
const { team, teamId, organizationId, organizationTimezone, canManage, permissionScope } = await usePlayerboardTeam()
const { loadSeasonFrom } = usePlayerboardRanking()
const { loadMatches } = usePlayerboardVeo()
const canManagePlayerboard = computed(() => (permissionScope.value ? useCan('playerboard.manage', permissionScope.value) : false))

const period = ref<'season' | 'all'>('season')
const periods = [{ kind: 'season', label: 'Saison' }, { kind: 'all', label: 'Gesamt' }] as const
const seasonFrom = ref<string | null>(null)
const matches = ref<PlayerboardVeoMatch[]>([])
const loading = ref(false)
const errorMessage = ref('')

/** Laedt Saisonanfang und Spiele des Zeitraums; spaete Antworten verfallen. */
const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  errorMessage.value = ''
  if (!teamId.value || !organizationId.value) {
    matches.value = []
    return
  }
  const requestedTeamId = teamId.value
  loading.value = true
  try {
    // Erst nach der Pruefung unten zuweisen: sonst stuende nach einem schnellen Mannschaftswechsel
    // der Saisonbeginn der vorigen Mannschaft ueber den Spielen der neuen.
    const loadedSeasonFrom = await loadSeasonFrom(organizationId.value, requestedTeamId, organizationTimezone.value)
    const range = period.value === 'season' && loadedSeasonFrom ? { from: loadedSeasonFrom } : {}
    const loaded = await loadMatches(requestedTeamId, range)
    if (!isLatest()) return
    seasonFrom.value = loadedSeasonFrom
    matches.value = loaded
  } catch (error) {
    if (isLatest()) errorMessage.value = playerboardErrorMessage(error, 'Die Spiele konnten nicht geladen werden.')
  } finally {
    if (isLatest()) loading.value = false
  }
}
await load()
watch([teamId, period], () => { void load() })

const record = computed(() => seasonRecord(matches.value))
const facts = computed(() => [
  { label: 'Siege · Unentschieden · Niederlagen', value: `${record.value.wins} · ${record.value.draws} · ${record.value.losses}` },
  { label: 'Tore', value: `${record.value.goalsFor} : ${record.value.goalsAgainst}` },
  { label: 'Spiele', value: `${matches.value.length}` },
])
const open = computed(() => openJerseys(matches.value))
const matchLink = (fixtureId: string) => `/playerboard/spiele/${fixtureId}?team=${teamId.value}`
</script>

<template>
  <div>
    <PageHeader title="Spiele" />

    <ModuleTeamChoice v-if="!team" module-name="PlayerBoard" />
    <template v-else>
      <PlayerboardPeriodPicker v-model="period" :periods="periods" :season-from="seasonFrom" />

      <p v-if="errorMessage" class="text-sm text-warning" role="alert">{{ errorMessage }}</p>
      <div v-else-if="!loading && matches.length === 0" class="card p-6 text-sm text-muted-foreground">
        <p>Für diesen Zeitraum gibt es noch keine Spiele mit Veo-Werten.</p>
        <p v-if="canManagePlayerboard" class="mt-2">
          <NuxtLink to="/playerboard/veo" class="font-semibold text-forest underline">Veo verbinden oder abgleichen</NuxtLink>
        </p>
      </div>
      <div v-else :aria-busy="loading" :class="loading ? 'opacity-60' : ''" class="space-y-4">
        <dl class="card flex flex-wrap gap-x-10 gap-y-3 px-5 py-4">
          <div v-for="fact in facts" :key="fact.label">
            <dt class="text-xs text-muted-foreground">{{ fact.label }}</dt>
            <dd class="font-display text-xl font-extrabold tabular-nums text-ink">{{ fact.value }}</dd>
          </div>
        </dl>

        <div v-if="canManage && open.count" class="card flex flex-wrap items-center gap-3 px-5 py-3">
          <p class="min-w-0 flex-1 text-sm text-ink">{{ open.count === 1 ? '1 Rückennummer aus Veo gehört' : `${open.count} Rückennummern aus Veo gehören` }} noch zu niemandem.</p>
          <NuxtLink :to="`${matchLink(open.fixtureId!)}&ansicht=spieler`" class="focus-ring inline-flex min-h-11 items-center rounded-xl border border-input bg-card px-4 text-sm font-semibold text-ink">Zuordnen</NuxtLink>
        </div>

        <ul class="card divide-y divide-border overflow-hidden">
          <li v-for="match in matches" :key="match.fixtureId">
            <NuxtLink :to="matchLink(match.fixtureId)" class="focus-ring flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-muted sm:px-5">
              <span class="w-16 shrink-0 rounded-xl py-2 text-center font-display text-xl font-extrabold tabular-nums" :class="scoreToneClass(match)">{{ scoreLabel(match) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-bold text-ink">gegen {{ match.opponentName ?? 'unbekannt' }}</span>
                <span class="block text-xs text-muted-foreground">{{ matchDayLabel(match, organizationTimezone) }}</span>
              </span>
              <ChevronRight :size="18" class="shrink-0 text-muted-foreground" aria-hidden="true" />
            </NuxtLink>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
