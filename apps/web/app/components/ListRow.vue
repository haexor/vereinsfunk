<script setup lang="ts">
import { NuxtLink } from '#components'

// Slots: default fuer das Zeichen links (z. B. GroupLogo), note fuer einen Zusatz hinter der zweiten Zeile,
// action statt der Aktion, wenn dort ein Zustand steht. Ohne to ist die Zeile kein Link.
defineProps<{ title: string; detail?: string; action?: string; to?: string | undefined }>()
</script>

<template>
  <component
    :is="to ? NuxtLink : 'div'"
    :to="to"
    class="flex items-center gap-4 px-5 py-4 sm:px-6"
    :class="to ? 'focus-ring transition hover:bg-hover' : ''"
  >
    <slot />
    <span class="min-w-0 flex-1">
      <span class="block text-sm font-semibold text-ink">{{ title }}</span>
      <span v-if="detail" class="mt-0.5 block text-xs text-muted-foreground">{{ detail }}<slot name="note" /></span>
    </span>
    <span class="shrink-0 text-sm font-semibold text-ink"><slot name="action">{{ action }}</slot></span>
  </component>
</template>
