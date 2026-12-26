<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'

// Jeder Schritt hat seine eigene Adresse, damit "Zurueck" im Browser zum vorigen Schritt fuehrt und ein
// neuer Link einen neuen Beitrag beginnt.
definePageMeta({ key: (route) => route.fullPath })
// Ohne Angabe in der Adresse ist der Anlass noch offen.
const isChoosing = Object.keys(useRoute().query).length === 0
</script>

<template>
  <div v-if="isChoosing">
    <NuxtLink to="/beitraege" class="focus-ring mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-forest"><ArrowLeft :size="15" /> Alle Beiträge</NuxtLink>
    <PageHeader title="Worum geht es?">Wähle ein Spiel, einen Termin oder ein eigenes Thema.</PageHeader>
    <PostStarters />
  </div>
  <PostComposer v-else />
</template>
