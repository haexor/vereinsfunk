<script setup lang="ts">
import { NuxtLink } from '#components'
import type { TeamCards } from '@vereinsfunk/contracts'
import { IdCard } from '@lucide/vue'
import { cardErrorMessage, cardTypeLabels, draftNote } from '../../utils/cardContent'
import { keepPhoto } from '../../utils/cardStage'

// specs/012: die Karten der oben gewaehlten Mannschaft. Wer sie bearbeitet, sieht den Entwurf, alle anderen die
// neueste gespeicherte Version; was jemand sieht, entscheidet die API.
const { team, teamId, scope } = await useModuleTeam(['card.view', 'card.manage'])
const { ofTeam } = useCards()
const lookOf = useCardLook(scope)

const cards = shallowRef<TeamCards | null>(null)
const errorMessage = ref('')

const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  cards.value = null
  errorMessage.value = ''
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

const tiles = computed(() => (cards.value?.people ?? []).flatMap((person) => person.cards.flatMap((card) => {
  const shown = card.draft ?? card.versions[0]
  if (!shown) return []
  return [{
    id: card.id, name: `${person.firstName} ${person.lastName}`, look: lookOf(card.type, shown.content, shown.photoUrl),
    detail: card.draft ? `${cardTypeLabels[card.type]} · ${draftNote(card)}` : cardTypeLabels[card.type],
    to: `/card-creator/${person.personId}?typ=${card.type}`,
  }]
})))
watch(tiles, (now) => now.forEach((tile) => keepPhoto(tile.look.photoUrl)))
const withoutCard = computed(() => (cards.value?.canManage ? cards.value.people.filter((person) => person.cards.length === 0) : []))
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
    <div v-else class="space-y-8">
      <ul v-if="tiles.length" class="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4" aria-label="Karten">
        <li v-for="tile in tiles" :key="tile.id" class="min-w-0">
          <component :is="cards.canManage ? NuxtLink : 'div'" :to="cards.canManage ? tile.to : undefined" class="block rounded-2xl" :class="cards.canManage && 'focus-ring'">
            <PlayerCard :look="tile.look" :detail="0.6" />
            <span class="block break-words px-1 text-center text-sm font-semibold">{{ tile.name }}</span>
            <span class="block px-1 text-center text-xs text-muted-foreground">{{ tile.detail }}</span>
          </component>
          <CardDownloads v-if="!cards.canManage" class="mt-3" :look="tile.look" />
        </li>
      </ul>
      <section v-if="cards.canManage" v-show="withoutCard.length" aria-labelledby="without-card">
        <h2 id="without-card" class="font-display text-lg font-bold">Noch ohne Karte</h2>
        <ul class="card mt-3 divide-y divide-border">
          <li v-for="person in withoutCard" :key="person.personId">
            <ListRow :to="`/card-creator/${person.personId}`" :title="`${person.firstName} ${person.lastName}`" action="Karte erstellen" />
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
