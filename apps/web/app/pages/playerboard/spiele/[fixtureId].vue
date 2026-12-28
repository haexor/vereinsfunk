<script setup lang="ts">
import { PlayerboardPlayerSchema, UuidSchema, type PlayerboardPlayer, type PlayerboardVeoAnalysisPart, type PlayerboardVeoMatch, type PlayerboardVeoMatchAnalysis, type PlayerboardVeoMatchTracks } from '@vereinsfunk/contracts'
import { DEFAULT_MATCH_PLAYER_COLUMNS } from '@vereinsfunk/domain'
import { ApiRequestError } from '../../../utils/apiClient'
import { playerboardErrorMessage } from '../../../utils/playerboardErrors'
import { matchDayLabel, scoreLabel, scoreToneClass } from '../../../utils/playerboardVeo'
import { availabilityHint, isPartAvailable, periodOptions } from '../../../utils/playerboardVeoAnalysis'
import { matchPlayerRows, playerRowName, type VeoPlayerRow } from '../../../utils/playerboardVeoPlayers'

// Spec 002, PR 2: Spielauswertung eines Veo-Spiels wie Veos Analyse-Seite -- Reiter Mannschaft,
// Spieler und Ereignisse. Jede Grafik erscheint nur, wenn Veo den Teil geliefert hat; sonst steht
// dort der Grund (FR-066). ?team= waehlt die Mannschaft, damit Links auch geteilt funktionieren.
// Ein Schluessel fuer alle Spiele: beim Wechsel ueber die Auswahl bleibt der offene Reiter stehen.
definePageMeta({ key: 'playerboard-match' })

const route = useRoute()
const { clubTeams, team, teamId, organizationTimezone, canManage } = await usePlayerboardTeam()
const { loadAnalysis, loadTracks } = usePlayerboardVeoAnalysis()
const { loadMatches } = usePlayerboardVeo()
const api = useApiClient()

const fixtureId = computed(() => UuidSchema.safeParse(route.params.fixtureId).data ?? null)
function applyRequestedTeam() {
  const requestedTeam = UuidSchema.safeParse(route.query.team).data
  if (requestedTeam && clubTeams.value.some((entry) => entry.id === requestedTeam)) teamId.value = requestedTeam
}
applyRequestedTeam()
// Auch beim Zurueckgehen zu einem Spiel einer anderen Mannschaft; steht vor dem Watcher, der laedt.
watch([fixtureId, () => route.query.team], applyRequestedTeam)

const analysis = ref<PlayerboardVeoMatchAnalysis | null>(null)
const notFound = ref(false)
const errorMessage = ref('')
const loadRuns = useLatestRequest()
/** keep: nach einer Zuordnung bleibt die Seite stehen, bis die neuen Werte da sind. */
async function load(keep = false) {
  const isLatest = loadRuns.begin()
  if (!keep) analysis.value = null
  notFound.value = false
  errorMessage.value = ''
  if (!teamId.value || !fixtureId.value) {
    notFound.value = Boolean(teamId.value)
    return
  }
  try {
    const loaded = await loadAnalysis(teamId.value, fixtureId.value)
    if (isLatest()) analysis.value = loaded
  } catch (error) {
    if (!isLatest()) return
    if (error instanceof ApiRequestError && error.statusCode === 404) notFound.value = true
    else errorMessage.value = playerboardErrorMessage(error, 'Die Spielauswertung konnte nicht geladen werden.')
  }
}
watch([teamId, fixtureId], () => { void load() })

// Alle Spiele der Mannschaft fuer die Auswahl im Kopf. Faellt sie aus, bleibt der Weg ueber die Liste.
const matches = ref<PlayerboardVeoMatch[]>([])
const matchesFailed = ref(false)
const matchRuns = useLatestRequest()
async function loadMatchOptions(keep = false) {
  const isLatest = matchRuns.begin()
  matchesFailed.value = false
  if (!keep) matches.value = []
  if (!teamId.value) return
  try {
    const loaded = await loadMatches(teamId.value, {})
    if (isLatest()) matches.value = loaded
  } catch {
    // Auswahl und Zuordnung fehlen; die Auswertung bleibt vollstaendig.
    if (isLatest()) matchesFailed.value = true
  }
}
// Zusammen laden, damit die Ueberschrift nicht erst als Text und dann als Auswahl erscheint.
await Promise.all([load(), loadMatchOptions()])
watch(teamId, () => { void loadMatchOptions() })
const selectedFixtureId = computed<string | null>({
  get: () => fixtureId.value,
  set: (value) => { if (value && value !== fixtureId.value) void navigateTo(`/playerboard/spiele/${value}?team=${teamId.value}`) },
})
// Aus der Liste, damit das Ergebnis beim Wechsel sofort zur Auswahl passt; ohne Liste aus der Auswertung.
const shownMatch = computed(() => matches.value.find((match) => match.fixtureId === fixtureId.value) ?? analysis.value)
// Zuordnungen kennt nur die Liste; die Auswertung nennt je Nummer bloss den Namen.
const matchPlayers = computed(() => matches.value.find((match) => match.fixtureId === fixtureId.value)?.players ?? [])

// Kader fuer Position und eigene Zeile in der Spielertabelle. Ohne Kader (Fehler, fehlendes Recht)
// zeigt die Tabelle die Werte trotzdem, die Spielerkarte nimmt dann Veos Rueckfall-Kacheln.
const roster = ref<PlayerboardPlayer[]>([])
const rosterState = ref<'loading' | 'failed' | 'ready'>('loading')
async function loadRoster() {
  roster.value = []
  rosterState.value = 'loading'
  if (!teamId.value) return
  const requested = teamId.value
  try {
    const loaded = await api.request(`/v1/playerboard/teams/${requested}/players`, {}, PlayerboardPlayerSchema.array())
    if (requested !== teamId.value) return
    roster.value = loaded
    rosterState.value = 'ready'
  } catch {
    // Nur Zusatzangaben; die Auswertung bleibt vollstaendig.
    if (requested === teamId.value) rosterState.value = 'failed'
  }
}
function retryAssignments() {
  void loadRoster()
  void loadMatchOptions(true)
}
void loadRoster()
watch(teamId, () => { void loadRoster() })

type Tab = 'team' | 'players' | 'events'
const tabs: { id: Tab; label: string }[] = [{ id: 'team', label: 'Mannschaft' }, { id: 'players', label: 'Spieler' }, { id: 'events', label: 'Ereignisse' }]
const tab = ref<Tab>(route.query.ansicht === 'spieler' ? 'players' : 'team')
function onTabKeydown(event: KeyboardEvent, index: number) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]!
  tab.value = next.id
  nextTick(() => document.getElementById(`veo-analysis-tab-${next.id}`)?.focus())
}

const ownLabel = computed(() => team.value?.name ?? 'Wir')
const opponentLabel = computed(() => analysis.value?.opponentName ?? 'Gegner')
const playersByJersey = computed(() => new Map((analysis.value?.players ?? []).map((player) => [player.jerseyNumber, player])))
/** "#7 Ada Arnold" fuer eigene, zugeordnete Spieler; sonst nur die Nummer. Gegner nie mit Namen. */
function playerLabel(side: 'own' | 'opponent', jerseyNumber: number | null): string {
  if (jerseyNumber === null) return 'ohne Nummer'
  const name = side === 'own' ? playersByJersey.value.get(jerseyNumber)?.name : null
  return name ? `#${jerseyNumber} ${name}` : `#${jerseyNumber}`
}
// Spielertabelle und Spielerkarte (Inventar §2.2, §2.3); die Halbzeitwahl gilt fuer beide.
const playerPeriod = ref<number | null>(null)
const playerRows = computed(() => matchPlayerRows(analysis.value?.players ?? [], roster.value, playerPeriod.value))
const selectedKey = ref<string | null>(null)
const selectedRow = computed<VeoPlayerRow | null>(() => playerRows.value.find((row) => row.key === selectedKey.value) ?? null)
watch([teamId, fixtureId], () => { selectedKey.value = null; playerPeriod.value = null })
const playerPeriodLabel = computed(() => periodOptions(analysis.value?.periods ?? []).find((option) => option.value === playerPeriod.value)?.label ?? 'Ganzes Spiel')

const hint = (part: PlayerboardVeoAnalysisPart) => (analysis.value ? availabilityHint(analysis.value.availability, part) : null)
const available = (part: PlayerboardVeoAnalysisPart) => Boolean(analysis.value && isPartAvailable(analysis.value.availability, part))
const heatmapAvailable = computed(() => available('tracking') || available('heatmaps'))
const statusNote = computed(() => {
  const status = analysis.value?.analysisStatus
  if (status === 'none') return 'Für dieses Spiel liegt noch keine Veo-Analyse vor. Der nächste Abgleich holt sie; bis dahin siehst du die Spielwerte.'
  if (status === 'pending') return 'Veo wertet dieses Spiel noch aus oder es fehlen Seiten und Halbzeiten. Der nächste Abgleich holt den Rest.'
  if (status === 'unavailable') return 'Veo liefert für dieses Spiel keine Analyse.'
  return ''
})
// Positionsdaten einmal je Spiel laden; Heatmap der Mannschaft und Spielerkarte teilen sie.
let tracksRequest: { key: string; promise: Promise<PlayerboardVeoMatchTracks> } | null = null
const tracksLoader = () => {
  const key = `${teamId.value}:${fixtureId.value}`
  if (tracksRequest?.key !== key) {
    const promise = loadTracks(teamId.value!, fixtureId.value!)
    promise.catch(() => { if (tracksRequest?.promise === promise) tracksRequest = null })
    tracksRequest = { key, promise }
  }
  return tracksRequest.promise
}

/** Nach einer Zuordnung aendern sich Namen in Auswahl, Tabelle und Karten. */
async function refresh() {
  tracksRequest = null
  await Promise.all([load(true), loadMatchOptions(true)])
}

// "So liest du ..." je Grafik (FR-004), nach Veos Erklaertexten.
const READ_ME = {
  stats: 'Die Balken zeigen, wie sich ein Wert zwischen beiden Mannschaften verteilt; die Heimmannschaft steht links. Der kleinere Wert ist abgeschwächt. Bei den Ballbesitz-Minuten steht in der Mitte die Zeit, in der keine Mannschaft den Ball hatte.',
  shots: 'Die Karte zeigt, wo die Abschlüsse beider Mannschaften waren; jede Mannschaft greift nach rechts an. Gefüllte Kreise sind Tore, Ringe Schüsse ohne Tor. Ein Klick öffnet die Stelle im Veo-Video. Links wählst du einen Spieler der eigenen Mannschaft.',
  passes: 'Die Passzonen zeigen, in welchem Drittel die angekommenen Pässe einer Mannschaft gespielt wurden – je kräftiger die Fläche, desto mehr Pässe.',
  possession: 'Die Ballbesitzzonen zeigen, in welchem Drittel eine Mannschaft den Ball hatte, durch Pässe und Dribblings.',
  passStrings: 'Passketten zählen, wie oft eine Mannschaft mehrere Pässe ohne Ballverlust aneinandergereiht hat. Viele kurze Ketten sprechen für direktes Spiel, lange für Spielkontrolle.',
  heatmap: 'Je röter die Fläche, desto mehr hielten sich die Feldspieler der Mannschaft dort auf – mit und ohne Ball. Mit den Schiebern wählst du einen Abschnitt der Halbzeit, links einen einzelnen Spieler der eigenen Mannschaft.',
  players: 'Die Tabelle zeigt die Werte, die Veo den Rückennummern zugeordnet hat. Sortiere mit einem Klick auf den Spaltenkopf; ein Klick auf einen Spieler öffnet seine Karte mit Heatmap und Schusskarte. Graue Zeilen sind Nummern, die noch keinem Spieler zugeordnet sind.',
  momentum: 'Ausschläge nach oben zeigen Druck der Heimmannschaft in der gegnerischen Hälfte, nach unten Druck der Gastmannschaft. Je höher der Ausschlag, desto näher war das Geschehen am Tor. Veo rechnet das aus Positionen und Laufwegen.',
} as const
</script>

<template>
  <div>
    <PageHeader title="Spiele" back-to="/playerboard/spiele" back-label="Alle Spiele" />
    <div class="mb-5 flex flex-wrap items-stretch gap-3">
      <div class="flex w-full min-w-0 items-stretch gap-3 lg:w-auto lg:max-w-3xl lg:flex-1">
        <h2 v-if="matches.length" class="flex min-w-0 flex-1">
          <PlayerboardMatchPicker v-model="selectedFixtureId" :matches="matches" :timezone="organizationTimezone" />
        </h2>
        <div v-else class="min-w-0 flex-1 self-center">
          <h2 class="font-display text-3xl font-extrabold tracking-[-.045em] text-ink">{{ shownMatch ? `gegen ${shownMatch.opponentName ?? 'unbekannt'}` : 'Spielauswertung' }}</h2>
          <p v-if="shownMatch" class="mt-1 text-sm text-muted-foreground">{{ matchDayLabel(shownMatch, organizationTimezone) }}</p>
        </div>
        <p
          v-if="shownMatch"
          class="flex shrink-0 items-center rounded-2xl px-4 font-display text-4xl font-extrabold tabular-nums sm:px-7 sm:text-6xl"
          :class="scoreToneClass(shownMatch)"
        ><span class="sr-only">Ergebnis </span>{{ scoreLabel(shownMatch) }}</p>
      </div>
      <a v-if="analysis?.veoUrl" :href="analysis.veoUrl" target="_blank" rel="noopener" class="focus-ring inline-flex min-h-11 items-center self-center rounded-xl border border-input bg-white px-4 text-sm font-semibold text-ink">In Veo öffnen ↗</a>
    </div>

    <ModuleTeamChoice v-if="!team" module-name="PlayerBoard" />
    <div v-else-if="notFound" class="card p-6 text-sm text-muted-foreground">
      <p>Dieses Spiel gibt es für {{ ownLabel }} nicht, oder du darfst seine Auswertung nicht sehen.</p>
      <NuxtLink to="/playerboard/spiele" class="mt-2 inline-flex min-h-11 items-center font-semibold text-forest underline">Zu den Spielen</NuxtLink>
    </div>
    <p v-else-if="errorMessage && !analysis" class="text-sm text-warning" role="alert">{{ errorMessage }}</p>
    <template v-else-if="analysis">
      <p v-if="errorMessage" class="mb-4 text-sm text-warning" role="alert">{{ errorMessage }}</p>
      <p v-if="statusNote" class="mb-4 rounded-xl bg-muted p-3 text-sm text-muted-foreground">{{ statusNote }}</p>

      <div class="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Ansicht">
        <button
          v-for="(entry, index) in tabs"
          :id="`veo-analysis-tab-${entry.id}`"
          :key="entry.id"
          type="button"
          role="tab"
          :aria-selected="tab === entry.id"
          :aria-controls="`veo-analysis-panel-${entry.id}`"
          :tabindex="tab === entry.id ? 0 : -1"
          class="focus-ring min-h-11 rounded-xl border px-4 text-sm"
          :class="tab === entry.id ? 'border-primary bg-primary/10 text-ink' : 'border-input bg-white text-ink'"
          @click="tab = entry.id"
          @keydown="onTabKeydown($event, index)"
        >{{ entry.label }}</button>
      </div>

      <div v-if="tab === 'team'" id="veo-analysis-panel-team" role="tabpanel" aria-labelledby="veo-analysis-tab-team" class="grid gap-6 lg:grid-cols-2">
        <PlayerboardVeoAnalysisSection title="Spielwerte" :read-me="READ_ME.stats">
          <PlayerboardVeoStatComparison :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Schusskarte" :read-me="READ_ME.shots" :hint="hint('shots')" class="lg:col-span-2">
          <PlayerboardVeoShotMap :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" :player-label="playerLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Passzonen" :read-me="READ_ME.passes" :hint="hint('passes')">
          <PlayerboardVeoThirds :analysis="analysis" kind="pass" :own-label="ownLabel" :opponent-label="opponentLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Ballbesitzzonen" :read-me="READ_ME.possession" :hint="hint('possession')">
          <PlayerboardVeoThirds :analysis="analysis" kind="possession" :own-label="ownLabel" :opponent-label="opponentLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Passketten" :read-me="READ_ME.passStrings" :hint="hint('passStrings')">
          <PlayerboardVeoPassStrings :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Heatmap" :read-me="READ_ME.heatmap" :hint="heatmapAvailable ? null : hint('tracking')" class="lg:col-span-2">
          <PlayerboardVeoTeamHeatmap :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" :load-tracks="tracksLoader" :player-label="playerLabel" />
        </PlayerboardVeoAnalysisSection>
        <PlayerboardVeoAnalysisSection title="Spielverlauf" :read-me="READ_ME.momentum" :hint="hint('momentum')" class="lg:col-span-2">
          <PlayerboardVeoMomentum :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" />
        </PlayerboardVeoAnalysisSection>
      </div>

      <div v-else-if="tab === 'players'" id="veo-analysis-panel-players" role="tabpanel" aria-labelledby="veo-analysis-tab-players">
        <PlayerboardVeoAssignments
          v-if="canManage && fixtureId && roster.length && matchPlayers.length"
          :key="fixtureId" :fixture-id="fixtureId" :players="matchPlayers" :roster="roster" :on-assigned="refresh" class="mb-4"
        />
        <div v-else-if="canManage && (rosterState === 'failed' || matchesFailed)" class="card mb-4 flex flex-wrap items-center gap-3 px-4 py-3" role="alert">
          <p class="min-w-0 flex-1 text-sm text-warning">Die Zuordnung der Rückennummern konnte nicht geladen werden.</p>
          <button type="button" class="focus-ring min-h-11 rounded-xl border border-input bg-card px-4 text-sm font-semibold text-ink" @click="retryAssignments">Erneut laden</button>
        </div>
        <p v-else-if="canManage && rosterState === 'ready' && !roster.length && matchPlayers.length" class="card mb-4 px-4 py-3 text-sm text-muted-foreground">
          Rückennummern lassen sich zuordnen, sobald der <NuxtLink to="/playerboard/kader" class="font-semibold text-forest underline">Kader</NuxtLink> Spieler hat.
        </p>
        <template v-if="analysis.players.length">
          <PlayerboardVeoPanelFilters v-model:period="playerPeriod" :periods="analysis.periods" :own-label="ownLabel" :opponent-label="opponentLabel" :with-team="false" />
          <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <PlayerboardVeoAnalysisSection title="Spielerwerte" :read-me="READ_ME.players">
              <PlayerboardVeoPlayerStatsTable
                :rows="playerRows" :caption="`Spielerwerte gegen ${opponentLabel}, ${playerPeriodLabel}`" storage-key="vereinsfunk.veo.match-columns"
                :default-columns="DEFAULT_MATCH_PLAYER_COLUMNS" :selected-key="selectedKey" @select="(row) => { selectedKey = row.key }"
              />
            </PlayerboardVeoAnalysisSection>
            <!-- Auf dem Handy als Blatt von unten ueber der Tabelle, ab lg als Seitenleiste. -->
            <div v-if="selectedRow" class="fixed inset-0 z-30 bg-black/30 lg:hidden" aria-hidden="true" @click="selectedKey = null" />
            <div
              v-if="selectedRow"
              class="fixed inset-x-0 bottom-0 z-40 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.18)] lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:rounded-2xl lg:shadow-none"
            >
              <PlayerboardVeoPlayerCard :row="selectedRow" :source-label="`gegen ${opponentLabel} · ${playerPeriodLabel}`" @close="selectedKey = null">
                <template #maps>
                  <PlayerboardVeoPlayerMatchMaps
                    v-if="selectedRow.jerseyNumber !== null" :key="selectedRow.key" :analysis="analysis" :jersey-number="selectedRow.jerseyNumber"
                    :player-label="playerRowName(selectedRow)" :load-tracks="tracksLoader"
                  />
                </template>
              </PlayerboardVeoPlayerCard>
            </div>
            <p v-else class="hidden rounded-2xl border border-dashed border-input p-4 text-sm text-muted-foreground lg:block">Wähle einen Spieler, um seine Karte zu sehen.</p>
          </div>
        </template>
        <p v-else class="text-sm text-muted-foreground">Veo hat zu diesem Spiel keine Spielerwerte geliefert.</p>
      </div>

      <div v-else id="veo-analysis-panel-events" role="tabpanel" aria-labelledby="veo-analysis-tab-events">
        <PlayerboardVeoAnalysisSection title="Ereignisse" :hint="hint('events')">
          <PlayerboardVeoEvents :analysis="analysis" :own-label="ownLabel" :opponent-label="opponentLabel" :player-label="playerLabel" />
        </PlayerboardVeoAnalysisSection>
      </div>
    </template>
  </div>
</template>
