<script setup lang="ts">
import type { Component } from 'vue'

// Ein Satz, was hier erscheinen wird. Nie fuer einen Ladefehler.
defineProps<{ icon?: Component }>()
</script>

<template>
  <div class="break-words p-8 text-center text-sm text-muted-foreground">
    <span v-if="icon" class="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary">
      <component :is="icon" :size="20" />
    </span>
    <slot />
  </div>
</template>
