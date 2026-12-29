<script setup lang="ts">
import type { MatchspaceGame } from '@vereinsfunk/contracts'
import { matchspaceErrorMessage, playedOnLabel, sceneLabel } from '../../../utils/matchspaceText'

// specs/007: ein Spiel mit seinen Szenen. ?team= waehlt die Mannschaft (middleware/groupLink), damit
// Links auch geteilt funktionieren; ?szene= die Szene.
const route = useRoute()
const { team, teamId } = await useModuleTeam('matchspace.view')
const { openTeam } = useMatchspace()
const gameId = computed(() => String(route.params.gameId ?? ''))

const client = shallowRef<Awaited<ReturnType<typeof openTeam>> | null>(null)
const game = shallowRef<MatchspaceGame | null>(null)
const errorMessage = ref('')

const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  game.value = null
  client.value = null
  errorMessage.value = ''
  if (!teamId.value || !gameId.value) return
  try {
    const opened = await openTeam(teamId.value)
    const loaded = await opened.game(gameId.value)
    if (!isLatest()) return
    client.value = opened
    game.value = loaded
  } catch (error) {
    if (isLatest()) errorMessage.value = matchspaceErrorMessage(error)
  }
}
// Ein Spiel gehoert zu einer Mannschaft: wer oben eine andere waehlt, will deren Spiele.
// Auch ueber den Verein hinweg (dazwischen ist keine Mannschaft gewaehlt) zaehlt die zuletzt gezeigte.
let shownTeam = team.value?.id
watch(() => team.value?.id, (now) => {
  if (!now) return
  if (shownTeam && now !== shownTeam) void navigateTo('/matchspace/spiele')
  shownTeam = now
})
onMounted(() => {
  watch([() => team.value?.id, gameId], load, { immediate: true })
})

const selected = computed(() => game.value?.scenes.find((scene) => scene.id === route.query.szene) ?? game.value?.scenes[0] ?? null)
const sceneTo = (id: string) => ({ query: { ...route.query, szene: id } })
</script>

<template>
  <div>
    <PageHeader :title="game ? `Gegen ${game.opponentName}` : 'Spiel'" back-to="/matchspace/spiele" back-label="Alle Spiele">
      <template v-if="game">{{ playedOnLabel(game.playedOn) }}</template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="Matchspace" permission="matchspace.view" />
    <p v-else-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
    <p v-else-if="!game || !client" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <section v-else-if="!selected" class="card">
      <EmptyState>Zu diesem Spiel gibt es noch keine Szene.</EmptyState>
    </section>
    <div v-else class="space-y-4">
      <nav aria-label="Szenen" class="flex flex-wrap gap-2">
        <ShadcnButton v-for="scene in game.scenes" :key="scene.id" as-child :variant="scene.id === selected.id ? 'default' : 'outline'">
          <NuxtLink :to="sceneTo(scene.id)" replace :aria-current="scene.id === selected.id ? 'true' : undefined">{{ sceneLabel(scene) }}</NuxtLink>
        </ShadcnButton>
      </nav>
      <ClientOnly>
        <MatchStage :key="`${teamId}/${selected.id}`" :base="client.sceneBase(selected.id)" :fetch="client.fetch" />
      </ClientOnly>
    </div>
  </div>
</template>
