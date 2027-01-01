<script setup lang="ts">
import type { TeamCards } from '@vereinsfunk/contracts'
import { IdCard } from '@lucide/vue'
import { cardErrorMessage, matchingPeople } from '../../utils/cardContent'

// specs/012: die Personen der oben gewaehlten Mannschaft mit der Zahl ihrer Karten. Gezeichnet werden Karten erst
// in der Sammlung einer Person, sonst wird die Seite mit den Jahren unuebersichtlich.
const { team, teamId } = await useModuleTeam(['card.view', 'card.manage'])
const { ofTeam } = useCards()

const cards = shallowRef<TeamCards | null>(null)
const errorMessage = ref('')
const query = ref('')

const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  cards.value = null
  errorMessage.value = ''
  query.value = ''
  if (!teamId.value) return
  try {
    const loaded = await ofTeam(teamId.value)
    if (isLatest()) cards.value = loaded
  } catch (error) {
    if (isLatest()) errorMessage.value = cardErrorMessage(error, 'Die Karten konnten nicht geladen werden. Lade die Seite neu.')
  }
}
onMounted(() => {
  watch(() => team.value?.id, load, { immediate: true })
})

const found = computed(() => (cards.value ? matchingPeople(cards.value.people, query.value) : []))
const countText = (count: number) => (count === 0 ? 'Noch keine Karte' : count === 1 ? '1 Karte' : `${count} Karten`)
</script>

<template>
  <div>
    <PageHeader title="Karten">Sammelkarten eurer Mannschaft, zum Laden als Bild oder Video.</PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="Card Creator" :permission="['card.view', 'card.manage']" />
    <p v-else-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
    <p v-else-if="!cards" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <section v-else-if="cards.people.length === 0" class="card">
      <EmptyState :icon="IdCard">{{ cards.canManage ? 'In dieser Mannschaft ist noch niemand. Ordne ihr zuerst unter „Mitglieder“ Personen zu.' : 'Hier erscheinen die Karten eurer Mannschaft, sobald welche gespeichert sind.' }}</EmptyState>
    </section>
    <template v-else>
      <ListFilterBar v-model:query="query" search-label="Name suchen" filter="" :options="[]" />
      <EmptyState v-if="!found.length" class="card">Niemand in dieser Mannschaft heißt so.</EmptyState>
      <ul v-else class="card divide-y divide-border" aria-label="Personen">
        <li v-for="person in found" :key="person.personId">
          <ListRow :to="`/card-creator/${person.personId}`" :title="`${person.firstName} ${person.lastName}`" :action="countText(person.cardCount)" />
        </li>
      </ul>
    </template>
  </div>
</template>
