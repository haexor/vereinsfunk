<script setup lang="ts">
import type { ShellPage } from '../modules/areas'

defineProps<{ label: string; pages: readonly ShellPage[] }>()

const list = useActiveLinkInView()
</script>

<template>
  <nav :aria-label="`${label}: Unterseiten`" class="-mt-4 mb-8 border-b border-border">
    <div ref="list" class="-mb-px flex gap-5 overflow-x-auto [scrollbar-width:none]">
      <NuxtLink
        v-for="page in pages"
        :key="page.to"
        :to="page.to"
        class="focus-ring flex min-h-11 shrink-0 items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground transition hover:text-ink"
        exact-active-class="border-primary! text-ink!"
        >{{ page.label }}</NuxtLink
      >
    </div>
  </nav>
</template>
