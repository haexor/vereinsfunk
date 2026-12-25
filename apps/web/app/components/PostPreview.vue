<script setup lang="ts">
import type { PostDetail } from '@vereinsfunk/contracts'

defineProps<{
  // Name und Logo der Gruppe, unter der der Beitrag erscheint.
  groupName: string
  logoUrl: string | undefined
  caption: string
  media: PostDetail['media']
}>()

// Signierte Adressen laufen nach zehn Minuten ab.
const failedIds = ref(new Set<string>())
</script>

<template>
  <article class="card overflow-hidden" aria-label="So sieht der Beitrag aus">
    <div class="flex items-center gap-3 p-4">
      <GroupLogo :name="groupName" :logo-url="logoUrl" />
      <strong class="min-w-0 truncate text-sm">{{ groupName }}</strong>
    </div>
    <div
      v-if="media.length"
      class="flex snap-x snap-mandatory overflow-x-auto bg-muted"
      :tabindex="media.length > 1 ? 0 : undefined"
      :role="media.length > 1 ? 'region' : undefined"
      :aria-label="media.length > 1 ? `${media.length} Bilder, seitlich blättern` : undefined"
    >
      <div v-for="item in media" :key="item.id" class="grid w-full shrink-0 snap-center place-items-center">
        <p v-if="!item.signedUrl || failedIds.has(item.id)" class="px-6 py-24 text-center text-sm text-muted-foreground">
          {{ item.signedUrl ? 'Das Bild ist nicht mehr abrufbar. Lade die Seite neu.' : 'Das Bild ist noch nicht fertig.' }}
        </p>
        <video v-else-if="item.mimeType?.startsWith('video/')" :src="item.signedUrl" controls class="w-full" @error="failedIds.add(item.id)" />
        <img v-else :src="item.signedUrl" :alt="item.altText || 'Bild zum Beitrag'" class="w-full" @error="failedIds.add(item.id)" />
      </div>
    </div>
    <p v-if="media.length > 1" class="px-4 pt-3 text-xs text-muted-foreground">{{ media.length }} Bilder, seitlich blättern</p>
    <p class="p-4 text-sm leading-relaxed break-words whitespace-pre-line">{{ caption }}</p>
  </article>
</template>
