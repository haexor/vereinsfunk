<script setup lang="ts">
import { MediaAssetSummarySchema, type MediaAssetSummary } from '@vereinsfunk/contracts'

// Womit ein neuer Beitrag beginnen kann: ein Anlass aus dem Kalender oder ein Bild, das es schon gibt.
const api = useApiClient()
const { organizationId, departmentId, teamId, organizationTimezone } = await useActiveScope()
const onlyMine = ref(false)
const assets = ref<MediaAssetSummary[]>([])
const loading = ref(false)
const failed = ref(false)

const { ready } = useScopedLoad(() => `${organizationId.value}:${departmentId.value}:${teamId.value}:${onlyMine.value}`, async (_key, isLatest) => {
  assets.value = []
  failed.value = false
  if (!organizationId.value) return
  loading.value = true
  try {
    // reviewedOnly: Ein Bild ohne abgeschlossene Personen-Pruefung lehnt die Textwerkstatt ab.
    const loaded = await api.request('/v1/media-assets', {
      query: { organizationId: organizationId.value, departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined, mimeTypePrefix: 'image/', reviewedOnly: true, createdBy: onlyMine.value ? 'me' : undefined },
    }, MediaAssetSummarySchema.array())
    if (isLatest()) assets.value = loaded.filter((asset) => asset.signedUrl)
  } catch {
    if (isLatest()) failed.value = true
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

function dayLabel(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: organizationTimezone.value }).format(new Date(iso))
}
</script>

<template>
  <div class="space-y-6">
    <ContentSuggestionList :organization-id="organizationId" :department-id="departmentId" :team-id="teamId" :timezone="organizationTimezone" />
    <section class="card p-5" aria-labelledby="starter-media">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="starter-media" class="font-display text-lg font-bold">Mit einem vorhandenen Bild beginnen</h2>
        <label class="flex min-h-11 items-center gap-2 text-sm"><input v-model="onlyMine" type="checkbox" class="rounded border-border" /> Nur meine</label>
      </div>
      <p v-if="loading" class="mt-3 text-sm text-muted-foreground">Bilder werden geladen …</p>
      <p v-else-if="failed" role="alert" class="mt-3 text-sm text-destructive">Die Bilder konnten nicht geladen werden. Bitte lade die Seite neu.</p>
      <EmptyState v-else-if="!assets.length">Hier erscheinen Bilder, sobald ihre Personen-Prüfung abgeschlossen ist.</EmptyState>
      <ul v-else class="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
        <li v-for="asset in assets" :key="asset.id">
          <NuxtLink :to="`/erstellen?mediaAssetId=${asset.id}`" class="focus-ring block overflow-hidden rounded-xl border border-border">
            <img :src="asset.signedUrl!" :alt="`Bild vom ${dayLabel(asset.createdAt)} verwenden`" loading="lazy" class="aspect-square w-full object-cover transition hover:opacity-85" />
          </NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>
