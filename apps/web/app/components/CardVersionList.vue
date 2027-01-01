<script setup lang="ts">
import type { CardVersion } from '@vereinsfunk/contracts'
import { Trash2 } from '@lucide/vue'
import type { CardLook } from '../utils/cardStage'

// specs/012: der Verlauf einer Karte, neueste Version zuerst.
const props = defineProps<{ versions: readonly (CardVersion & { look: CardLook })[]; timezone: string; deletable?: boolean }>()
defineEmits<{ delete: [version: CardVersion] }>()

const savedAt = (value: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: props.timezone }).format(new Date(value))
</script>

<template>
  <ul class="divide-y divide-border">
    <li v-for="version in versions" :key="version.id" class="flex flex-wrap items-center gap-4 px-5 py-3 sm:px-6">
      <PlayerCard class="max-w-20 shrink-0" :look="version.look" :detail="0.3" />
      <div class="min-w-24 flex-1"><p class="text-sm font-semibold">Version {{ version.number }}</p><p class="text-xs text-muted-foreground">{{ savedAt(version.createdAt) }}</p></div>
      <CardDownloads :look="version.look" />
      <ShadcnButton v-if="deletable" type="button" size="icon" variant="ghost" class="size-11" :aria-label="`Version ${version.number} löschen`" @click="$emit('delete', version)"><Trash2 :size="18" /></ShadcnButton>
    </li>
  </ul>
</template>
