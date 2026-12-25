<script setup lang="ts">
import type { ShellPage } from '../modules/areas'

defineProps<{
  heading: string
  items: readonly ShellPage[]
  // Beschriftung des aktiven Menuepunkts; er bleibt es auch auf Unterseiten mit anderer Adresse.
  activeLabel: string | null
}>()

const list = useActiveLinkInView()
</script>

<template>
  <!-- Auf dem Telefon eine Zeile zum Wischen, sonst eine Spalte neben dem Inhalt. -->
  <nav :aria-label="heading" class="border-b border-border lg:w-52 lg:shrink-0 lg:overflow-y-auto lg:border-0 lg:py-8 lg:pl-5">
    <p class="mb-3 hidden px-3 font-display text-base font-bold lg:block">{{ heading }}</p>
    <div ref="list" class="flex gap-1 overflow-x-auto p-2 [scrollbar-width:none] lg:flex-col lg:p-0">
      <NuxtLink
        v-for="item in items"
        :key="item.label"
        :to="item.to"
        class="focus-ring flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm transition"
        :class="item.label === activeLabel ? 'bg-ink/10 font-bold text-ink' : 'font-medium text-ink hover:bg-ink/5'"
        :aria-current="item.label === activeLabel ? 'true' : undefined"
        >{{ item.label }}</NuxtLink
      >
    </div>
  </nav>
</template>
