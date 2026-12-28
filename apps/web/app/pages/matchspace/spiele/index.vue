<script setup lang="ts">
import type { MatchspaceGameSummary } from '@vereinsfunk/contracts'
import { Rotate3d } from '@lucide/vue'
import { matchspaceErrorMessage, playedOnLabel } from '../../../utils/matchspaceText'

// specs/007: die fertigen Spiele der oben gewaehlten Mannschaft.
const { team, teamId } = await useModuleTeam('matchspace.view')
const { openTeam } = useMatchspace()

const games = ref<MatchspaceGameSummary[]>([])
const loading = ref(true)
const errorMessage = ref('')

const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  games.value = []
  errorMessage.value = ''
  if (!teamId.value) return
  loading.value = true
  try {
    const client = await openTeam(teamId.value)
    const loaded = await client.games()
    if (isLatest()) games.value = loaded
  } catch (error) {
    if (isLatest()) errorMessage.value = matchspaceErrorMessage(error)
  } finally {
    if (isLatest()) loading.value = false
  }
}
onMounted(() => {
  watch(() => team.value?.id, load, { immediate: true })
})
</script>

<template>
  <div>
    <PageHeader title="Spiele">Spiele eurer Mannschaft zum Ansehen in 3D.</PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="Matchspace" permission="matchspace.view" />
    <p v-else-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
    <p v-else-if="loading" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <section v-else class="card">
      <EmptyState v-if="games.length === 0" :icon="Rotate3d">Hier erscheinen die Spiele eurer Mannschaft, sobald sie in 3D berechnet sind.</EmptyState>
      <ul v-else class="divide-y divide-border">
        <li v-for="game in games" :key="game.id">
          <ListRow
            :to="`/matchspace/spiele/${encodeURIComponent(game.id)}?team=${teamId}`"
            :title="`Gegen ${game.opponentName}`"
            :detail="`${playedOnLabel(game.playedOn)} · ${game.sceneCount} ${game.sceneCount === 1 ? 'Szene' : 'Szenen'}`"
            action="Ansehen"
          />
        </li>
      </ul>
    </section>
  </div>
</template>
