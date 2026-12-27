<script setup lang="ts">
import type { IntegrationSyncConflict } from '@vereinsfunk/contracts'
import { questionText } from '../utils/dataSources'

// Offene Fragen aus dem Abgleich. Die Entscheidung wird nur gemerkt, sie aendert keine Daten --
// deshalb gibt es keinen Knopf "Uebernehmen".
defineProps<{ conflicts: IntegrationSyncConflict[]; busyId: string | null }>()
const emit = defineEmits<{ resolve: [conflict: IntegrationSyncConflict, resolution: 'keep_current' | 'ignore_permanently'] }>()
</script>

<template>
  <ul class="divide-y divide-border">
    <li v-for="conflict in conflicts" :key="conflict.id" class="py-4 first:pt-0 last:pb-0">
      <p class="text-sm font-semibold">{{ questionText(conflict) }}</p>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="focus-ring min-h-11 rounded-xl border border-border bg-card px-4 text-sm font-semibold disabled:opacity-50" :disabled="busyId === conflict.id" @click="emit('resolve', conflict, 'keep_current')">So lassen</button>
        <button type="button" class="focus-ring min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50" :disabled="busyId === conflict.id" @click="emit('resolve', conflict, 'ignore_permanently')">Nicht mehr fragen</button>
      </div>
    </li>
  </ul>
</template>
