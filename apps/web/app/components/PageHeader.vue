<script setup lang="ts">
// Slots: default fuer den Satz unter dem Titel, note fuer einen Verweis darunter.
defineProps<{ eyebrow?: string; title: string }>()
</script>

<template>
  <header class="mb-8">
    <div v-if="eyebrow" class="eyebrow mb-3">{{ eyebrow }}</div>
    <h1 class="font-display text-3xl font-extrabold tracking-[-.04em]">{{ title }}</h1>
    <p v-if="$slots.default" class="mt-2 max-w-3xl text-sm text-muted-foreground"><slot /></p>
    <p v-if="$slots.note" class="mt-3 max-w-3xl text-xs text-muted-foreground"><slot name="note" /></p>
  </header>
</template>
