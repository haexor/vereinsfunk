<script setup lang="ts">
// Ein Zustand statt der Seite: waehrend des Ladens, ohne Recht und nach einem Fehler.
defineProps<{ canManage: boolean; loading?: boolean; error?: string }>()
</script>

<template>
  <p v-if="!canManage" class="card p-8 text-center text-sm text-muted-foreground">Das übernimmt die Vereinsleitung. Wählt dazu oben den ganzen Verein.</p>
  <p v-else-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
  <p v-else-if="error" role="alert" class="card p-5 text-sm text-destructive">{{ error }}</p>
  <slot v-else />
</template>
