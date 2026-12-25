<script setup lang="ts">
import { fixtureScore, formatDay, matchTitle, type PlayedFixture } from '../utils/startPage'

defineProps<{
  match: PlayedFixture
  timezone: string
  // Adressen der beiden Aktionen; ohne Adresse fehlt der Knopf.
  detailsTo: string | null
  postTo: string | null
}>()
</script>

<template>
  <article class="relative isolate flex min-h-72 flex-col overflow-hidden rounded-3xl bg-brand p-6 text-on-brand" aria-label="Letztes Spiel">
    <svg viewBox="0 0 200 200" class="absolute -z-10 -bottom-10 -right-10 h-64 w-64 opacity-20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M20 0v200M20 20h180M110 20v180" />
      <circle cx="110" cy="110" r="45" />
    </svg>
    <p class="text-sm">Letztes Spiel, {{ formatDay(match.kickoff_at, timezone) }}</p>
    <div class="my-auto py-6">
      <p class="font-display text-5xl font-extrabold">{{ fixtureScore(match) }}</p>
      <h2 class="mt-2 font-display text-base font-bold">{{ matchTitle(match) }}</h2>
    </div>
    <div v-if="detailsTo || postTo" class="flex flex-wrap gap-2 text-sm font-bold">
      <!-- Der Link spannt sich ueber die ganze Karte. -->
      <NuxtLink
        v-if="detailsTo"
        :to="detailsTo"
        class="focus-ring inline-flex min-h-11 items-center rounded-xl bg-brand-accent px-4 text-on-brand-accent after:absolute after:inset-0"
        >Spiel öffnen</NuxtLink
      >
      <NuxtLink
        v-if="postTo"
        :to="postTo"
        class="focus-ring inline-flex min-h-11 items-center relative z-10 rounded-xl border border-current px-4"
        >Beitrag schreiben</NuxtLink
      >
    </div>
  </article>
</template>
