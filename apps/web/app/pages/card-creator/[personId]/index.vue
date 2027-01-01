<script setup lang="ts">
import { CardTypeSchema, type Card, type PersonCards } from '@vereinsfunk/contracts'
import { IdCard } from '@lucide/vue'
import { ApiRequestError } from '../../../utils/apiClient'
import { cardErrorMessage, cardTitle, cardTypeLabels, draftNote } from '../../../utils/cardContent'
import { keepPhoto } from '../../../utils/cardStage'

// specs/012: die Sammlung einer Person. Wer Karten bearbeitet, sieht den Entwurf, alle anderen die neueste
// gespeicherte Version; was jemand sieht, entscheidet die API.
const route = useRoute()
const { team, teamId, scope, organizationTimezone } = await useModuleTeam(['card.view', 'card.manage'])
const { ofPerson } = useCards()
const lookOf = useCardLook(scope)
const personId = computed(() => String(route.params.personId ?? ''))

const collection = shallowRef<PersonCards | null>(null)
const errorMessage = ref('')

const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  collection.value = null
  errorMessage.value = ''
  if (!teamId.value) return
  try {
    const loaded = await ofPerson(teamId.value, personId.value)
    if (isLatest()) collection.value = loaded
  } catch (error) {
    if (!isLatest()) return
    errorMessage.value = error instanceof ApiRequestError && error.code === 'not_found'
      ? 'In der gewählten Mannschaft gibt es für diese Person keine Karten.'
      : cardErrorMessage(error, 'Die Karten konnten nicht geladen werden. Lade die Seite neu.')
  }
}
// Wer oben eine andere Mannschaft waehlt, will deren Personen sehen.
watch(() => teamId.value, (now, before) => (before ? navigateTo('/card-creator') : now && load()))
onMounted(load)

const date = (value: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: organizationTimezone.value }).format(new Date(value))
const detail = (card: Card) => (card.draft ? `${draftNote(card)} · ${date(card.draft.updatedAt)}` : date(card.versions[0]!.createdAt))
const tiles = computed(() => (collection.value?.cards ?? []).flatMap((card) => {
  const shown = card.draft ?? card.versions[0]
  if (!shown) return []
  return [{
    id: card.id, title: cardTitle(card.type, shown.content), detail: detail(card), look: lookOf(card.type, shown.content, shown.photoUrl),
    to: collection.value!.canManage ? `/card-creator/${personId.value}/${card.id}` : `/card-creator/karte/${card.id}`,
  }]
}))
watch(tiles, (now) => now.forEach((tile) => keepPhoto(tile.look.photoUrl)))

const createCard = (type: unknown) => navigateTo({ path: `/card-creator/${personId.value}/${crypto.randomUUID()}`, query: { typ: String(type) } })
</script>

<template>
  <div>
    <PageHeader :title="collection ? `${collection.firstName} ${collection.lastName}` : 'Karten'" back-to="/card-creator" back-label="Alle Personen">
      <template v-if="collection?.canManage" #actions>
        <Select @update:model-value="createCard">
          <SelectTrigger class="min-h-11 min-w-44" aria-label="Neue Karte"><SelectValue placeholder="Neue Karte" /></SelectTrigger>
          <SelectContent><SelectItem v-for="value in CardTypeSchema.options" :key="value" :value="value">{{ cardTypeLabels[value] }}</SelectItem></SelectContent>
        </Select>
      </template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="Card Creator" :permission="['card.view', 'card.manage']" />
    <p v-else-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
    <p v-else-if="!collection" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <section v-else-if="!tiles.length" class="card">
      <EmptyState :icon="IdCard">Noch keine Karte. Lege oben mit „Neue Karte“ die erste an.</EmptyState>
    </section>
    <ul v-else class="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4" aria-label="Karten">
      <li v-for="tile in tiles" :key="tile.id" class="min-w-0">
        <NuxtLink :to="tile.to" class="focus-ring block rounded-2xl">
          <PlayerCard :look="tile.look" :detail="0.6" />
          <span class="block break-words px-1 text-center text-sm font-semibold">{{ tile.title }}</span>
          <span class="block px-1 text-center text-xs text-muted-foreground">{{ tile.detail }}</span>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
