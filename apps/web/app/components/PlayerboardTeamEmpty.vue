<script setup lang="ts">
import { Users } from '@lucide/vue'

// Paket 052, PR 3: Hinweis, solange keine Mannschaft gewaehlt ist (oder es im Arbeitsbereich
// keine gibt).
const { teams } = await usePlayerboardTeam()
</script>

<template>
  <section class="card">
    <EmptyState :icon="Users">
      <template v-if="teams.length === 0">
        In diesem Arbeitsbereich gibt es keine Mannschaft, auf die du Zugriff hast. Wähle links eine andere Abteilung oder lege unter „Abteilungen“ eine Mannschaft an.
      </template>
      <template v-else>Wähle oben eine Mannschaft.</template>
    </EmptyState>
  </section>
</template>
