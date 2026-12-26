<script setup lang="ts">
// Mehrere Fotos eines Beitrags: einzeln zum Durchblaettern oder zu einem Bild zusammengefuegt.
defineProps<{ organizationId: string; departmentId: string; teamId: string | null }>()
const mediaAssetIds = defineModel<string[]>('mediaAssetIds', { required: true })
const composedPreview = defineModel<{ mediaAssetId: string; signedUrl: string } | null>('composedPreview', { required: true })
const mode = defineModel<'carousel' | 'layout'>('mode', { required: true })

const MODES = [{ value: 'carousel', label: 'Zum Durchblättern' }, { value: 'layout', label: 'Als ein Bild' }] as const
// Die Adresse der Vorschau laeuft ab, waehrend die Seite offen ist; das Foto bleibt angehaengt.
const previewFailed = ref(false)
watch(composedPreview, () => { previewFailed.value = false })
function startOver() {
  composedPreview.value = null
  mediaAssetIds.value = []
  mode.value = 'carousel'
}
</script>

<template>
  <div v-if="composedPreview">
    <img v-if="!previewFailed" :src="composedPreview.signedUrl" alt="Zusammengefügtes Foto" class="max-h-64 w-auto rounded-xl" @error="previewFailed = true" />
    <p v-else class="text-sm text-muted-foreground">Die Vorschau ist abgelaufen. Das zusammengefügte Foto bleibt angehängt.</p>
    <ShadcnButton class="mt-2 min-h-11" variant="outline" @click="startOver">Andere Fotos wählen</ShadcnButton>
  </div>
  <div v-else class="empty:hidden">
    <template v-if="mediaAssetIds.length >= 2">
      <p class="mb-2 text-sm font-semibold">Wie sollen die Fotos erscheinen?</p>
      <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="Wie sollen die Fotos erscheinen?">
        <button
          v-for="item in MODES" :key="item.value" type="button"
          class="focus-ring min-h-11 rounded-xl border px-4 text-sm font-semibold"
          :class="mode === item.value ? 'border-primary bg-primary/10' : 'border-border'"
          :aria-pressed="mode === item.value"
          @click="mode = item.value"
        >{{ item.label }}</button>
      </div>
    </template>
    <!-- Ausserhalb der Bedingung: Eine veraltete Personen-Pruefung leert die Liste, den Hinweis dazu zeigt die Galerie. -->
    <PhotoLayoutGallery v-if="mode === 'layout'" v-model:media-asset-ids="mediaAssetIds" v-model:composed-preview="composedPreview" :organization-id="organizationId" :department-id="departmentId" :team-id="teamId" />
  </div>
</template>
