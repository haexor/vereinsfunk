<script setup lang="ts">
import type { Card } from '@vereinsfunk/contracts'
import { cardErrorMessage, cardTitle } from '../../../utils/cardContent'
import { keepPhoto } from '../../../utils/cardStage'

// specs/012: eine Karte mit ihrem Verlauf fuer alle, die Karten nur ansehen.
const route = useRoute()
const { team, teamId, scope, organizationTimezone } = await useModuleTeam(['card.view', 'card.manage'])
const cards = useCards()
const lookOf = useCardLook(scope)

const card = shallowRef<Card | null>(null)
const errorMessage = ref('')

async function load() {
  try {
    card.value = await cards.card(String(route.params.cardId ?? ''))
  } catch (error) {
    errorMessage.value = cardErrorMessage(error, 'Die Karte konnte nicht geladen werden. Lade die Seite neu.')
  }
}
// Wappen und Farben kommen aus der gewaehlten Gruppe. Ein Link oder Neuladen kann eine andere Mannschaft treffen
// als die der Karte; dann wird nichts gezeichnet. Wer von der Karte wegwaehlt, will die Personen der anderen.
const isForeign = computed(() => card.value !== null && card.value.teamId !== teamId.value)
watch(() => teamId.value, (_now, before) => { if (before && card.value?.teamId === before) navigateTo('/card-creator') })
onMounted(load)

const versions = computed(() => (card.value?.versions ?? []).map((version) => ({ ...version, look: lookOf(card.value!.type, version.content, version.photoUrl) })))
watch(versions, (now) => now.forEach((version) => keepPhoto(version.photoUrl)))
const newest = computed(() => versions.value[0])
</script>

<template>
  <div>
    <PageHeader :title="newest ? newest.content.name : 'Karte'" :back-to="card ? `/card-creator/${card.personId}` : '/card-creator'" back-label="Alle Karten">
      <template v-if="card && newest">{{ cardTitle(card.type, newest.content) }}</template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="Card Creator" :permission="['card.view', 'card.manage']" />
    <p v-else-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
    <p v-else-if="!card" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <p v-else-if="isForeign" role="alert" class="card p-8 text-center text-sm text-muted-foreground">Diese Karte gehört zu einer anderen Mannschaft. Wähle sie oben aus.</p>
    <p v-else-if="!newest" class="card p-8 text-center text-sm text-muted-foreground">Von dieser Karte ist noch keine Version gespeichert.</p>
    <div v-else class="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div class="lg:sticky lg:top-6">
        <PlayerCard class="mx-auto max-w-[19rem] lg:max-w-none" :look="newest.look" />
        <CardDownloads class="mt-3" :look="newest.look" />
      </div>
      <section class="card" aria-labelledby="versions-heading">
        <h2 id="versions-heading" class="p-5 pb-3 font-display text-lg font-bold sm:px-6">Verlauf</h2>
        <CardVersionList :versions="versions" :timezone="organizationTimezone" />
      </section>
    </div>
  </div>
</template>
