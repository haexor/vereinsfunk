<script setup lang="ts">
import type { IntegrationSyncRun } from '@vereinsfunk/contracts'
import { RUN_STATUS_LABELS, runSummary } from '../utils/dataSources'

defineProps<{ runs: IntegrationSyncRun[] }>()
</script>

<template>
  <p v-if="!runs.length" class="text-sm text-muted-foreground">Noch nie abgerufen.</p>
  <ul v-else class="divide-y divide-border">
    <li v-for="run in runs" :key="run.id" class="py-3 text-sm">
      <p class="font-semibold">{{ new Date(run.startedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) }}, {{ run.mode === 'dry_run' ? 'nur nachgesehen' : 'übernommen' }}</p>
      <p class="text-muted-foreground">{{ RUN_STATUS_LABELS[run.status] }}<template v-if="runSummary(run).length">: {{ runSummary(run).join(', ') }}</template></p>
    </li>
  </ul>
</template>
