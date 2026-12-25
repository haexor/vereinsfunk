<script setup lang="ts">
// Slots: default fuer das Zeichen links (z. B. GroupLogo), note fuer einen Zusatz hinter der zweiten Zeile.
defineProps<{ title: string; detail: string; action: string; to: string }>()
</script>

<template>
  <NuxtLink
    :to="to"
    class="focus-ring flex items-center gap-4 px-5 py-4 transition hover:bg-hover sm:px-6"
  >
    <slot />
    <span class="min-w-0 flex-1">
      <span class="block text-sm font-semibold text-ink">{{ title }}</span>
      <span class="mt-0.5 block text-xs text-muted-foreground">{{ detail }}<slot name="note" /></span>
    </span>
    <span class="shrink-0 text-sm font-semibold text-ink">{{ action }}</span>
  </NuxtLink>
</template>
