<script setup lang="ts">
import type { PlayerboardVeoTeamStat } from '@vereinsfunk/contracts'
import { categoryLabel, formatStatValue, scoreLabel, scoreToneClass, statLabel, statValues, teamStatsByCategory } from '../utils/playerboardVeo'
import type { VeoPlayerTableRow } from './PlayerboardVeoPlayerTable.vue'

// Paket 053, PR 3: ein Spiel mit Veo-Werten auf der oeffentlichen Mannschaftsseite. Mannschaftswerte
// eigene/gegnerische Seite, darunter die Spieler.
export interface VeoCardPlayer {
  jerseyNumber: number
  label: string
  stats: readonly { statType: string; category: string; value: number }[]
}
export interface VeoCardMatch {
  kickoffAt: string
  opponentName: string | null
  isHome: boolean | null
  ownScore: number | null
  opponentScore: number | null
  teamStats: readonly PlayerboardVeoTeamStat[]
  players: readonly VeoCardPlayer[]
}

const props = defineProps<{ match: VeoCardMatch; timezone: string }>()

const dateLabel = computed(() => new Intl.DateTimeFormat('de-DE', {
  weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: props.timezone,
}).format(new Date(props.match.kickoffAt)))
const categories = computed(() => teamStatsByCategory(props.match.teamStats))
const rows = computed<VeoPlayerTableRow[]>(() => props.match.players.map((player) => ({
  key: `${player.jerseyNumber}`,
  label: player.label,
  values: statValues(player.stats),
})))
</script>

<template>
  <article class="card p-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="text-xs text-muted-foreground">{{ dateLabel }}<template v-if="match.isHome !== null"> · {{ match.isHome ? 'Heim' : 'Auswärts' }}</template></p>
        <h2 class="mt-1 font-display text-xl font-extrabold tracking-[-.03em] text-ink">gegen {{ match.opponentName ?? 'unbekannt' }}</h2>
      </div>
      <p
        class="rounded-xl px-3 py-1 font-display text-2xl font-extrabold tabular-nums"
        :class="scoreToneClass(match)"
        :aria-label="`Ergebnis ${scoreLabel(match)}`"
      >
        {{ scoreLabel(match) }}
      </p>
    </header>

    <section v-if="categories.length" class="mt-5" aria-label="Mannschaftswerte">
      <div class="mb-1 grid grid-cols-[1fr_4rem_4rem] gap-2 text-[10px] font-bold uppercase tracking-[.08em] text-muted-foreground">
        <span>Mannschaft</span><span class="text-right">Wir</span><span class="text-right">Gegner</span>
      </div>
      <div v-for="group in categories" :key="group.category" class="border-t border-border py-2">
        <p class="mb-1 text-[11px] font-semibold text-muted-foreground">{{ categoryLabel(group.category) }}</p>
        <div v-for="row in group.rows" :key="row.statType" class="grid grid-cols-[1fr_4rem_4rem] gap-2 text-sm">
          <span class="text-ink">{{ statLabel(row.statType) }}</span>
          <span class="text-right font-semibold tabular-nums text-ink">{{ row.own === null ? '–' : formatStatValue(row.statType, row.own) }}</span>
          <span class="text-right tabular-nums text-muted-foreground">{{ row.opponent === null ? '–' : formatStatValue(row.statType, row.opponent) }}</span>
        </div>
      </div>
    </section>
    <p v-else class="mt-4 text-sm text-muted-foreground">Veo hat zu diesem Spiel keine Mannschaftswerte geliefert.</p>

    <section v-if="rows.length" class="mt-5" aria-label="Spielerwerte">
      <h3 class="mb-2 text-[10px] font-bold uppercase tracking-[.08em] text-muted-foreground">Spieler</h3>
      <PlayerboardVeoPlayerTable :rows="rows" :caption="`Spielerwerte gegen ${match.opponentName ?? 'unbekannt'}`" />
    </section>
  </article>
</template>
