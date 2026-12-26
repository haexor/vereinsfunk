<script setup lang="ts">
// Paket 052, PR 4: Einstieg in PlayerBoard fuer Spieler und Trainer -- die laufende Saison der
// gewaehlten Mannschaft.
const { team } = await usePlayerboardTeam()
</script>

<template>
  <div>
    <PageHeader title="Übersicht">
      <template #actions><PlayerboardTeamPicker /></template>
    </PageHeader>
    <PlayerboardTeamEmpty v-if="!team" />
    <template v-else>
      <PlayerboardSeasonSummary />
      <PlayerboardVeoOverview />
    </template>
  </div>
</template>
