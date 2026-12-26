<script setup lang="ts">
import { MediaAssetSummarySchema, type MediaAssetSummary } from '@vereinsfunk/contracts'

// Bilder des Bereichs, die sofort in einen Beitrag koennen. Ein Beitrag des ganzen Vereins nimmt keine
// Bilder einer Abteilung an.
const props = defineProps<{ organizationId: string; departmentId: string | null; teamId?: string | null; usedIds: string[] }>()
defineEmits<{ pick: [assetId: string] }>()

const api = useApiClient()
const { organizationTimezone } = await useActiveScope()
const onlyMine = ref(false)
const assets = ref<MediaAssetSummary[]>([])
const loading = ref(false)
const failed = ref(false)

useScopedLoad(() => `${props.organizationId}:${props.departmentId}:${props.teamId}:${onlyMine.value}`, async (_key, isLatest) => {
  assets.value = []
  failed.value = false
  loading.value = true
  try {
    // reviewedOnly: Ein Bild ohne abgeschlossene Personen-Pruefung lehnt die Textwerkstatt ab.
    const loaded = await api.request('/v1/media-assets', {
      query: { organizationId: props.organizationId, departmentId: props.departmentId ?? undefined, clubWideOnly: props.departmentId ? undefined : true, teamId: props.teamId ?? undefined, mimeTypePrefix: 'image/', reviewedOnly: true, createdBy: onlyMine.value ? 'me' : undefined },
    }, MediaAssetSummarySchema.array())
    if (isLatest()) assets.value = loaded.filter((asset) => asset.signedUrl)
  } catch {
    if (isLatest()) failed.value = true
  } finally {
    if (isLatest()) loading.value = false
  }
})

function dayLabel(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: organizationTimezone.value }).format(new Date(iso))
}
</script>

<template>
  <div>
    <label class="flex min-h-11 items-center gap-2 text-sm"><input v-model="onlyMine" type="checkbox" class="rounded border-border" /> Nur meine</label>
    <p v-if="loading" class="text-sm text-muted-foreground">Bilder werden geladen …</p>
    <p v-else-if="failed" role="alert" class="text-sm text-destructive">Die Bilder konnten nicht geladen werden. Bitte versuche es noch einmal.</p>
    <EmptyState v-else-if="!assets.length">Hier erscheinen Bilder, sobald ihre Personen-Prüfung abgeschlossen ist.</EmptyState>
    <ul v-else class="grid max-h-80 grid-cols-3 gap-3 overflow-y-auto p-1 sm:grid-cols-5">
      <li v-for="asset in assets" :key="asset.id">
        <button type="button" class="focus-ring block w-full overflow-hidden rounded-xl border border-border disabled:opacity-40" :disabled="usedIds.includes(asset.id)" @click="$emit('pick', asset.id)">
          <img :src="asset.signedUrl!" :alt="`Bild vom ${dayLabel(asset.createdAt)} verwenden`" loading="lazy" class="aspect-square w-full object-cover transition hover:opacity-85" />
        </button>
      </li>
    </ul>
  </div>
</template>
