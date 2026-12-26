<script setup lang="ts">
// Jeder Schritt hat seine eigene Adresse, damit "Zurueck" im Browser zum vorigen Schritt fuehrt und ein
// neuer Link einen neuen Beitrag beginnt.
definePageMeta({ key: (route) => route.fullPath })
// Ohne Angabe in der Adresse ist der Anlass noch offen.
const isChoosing = Object.keys(useRoute().query).length === 0
</script>

<template>
  <div v-if="isChoosing">
    <PageHeader title="Worum geht es?" back-to="/beitraege" back-label="Alle Beiträge">Wähle ein Spiel, einen Termin oder ein eigenes Thema.</PageHeader>
    <PostStarters />
  </div>
  <PostComposer v-else />
</template>
