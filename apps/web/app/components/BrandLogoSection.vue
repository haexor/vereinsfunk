<script setup lang="ts">
import { Upload } from '@lucide/vue'
import type { BrandAssetRow } from '../composables/useBrandAssets'

// Logo-Dateien der Gruppe und die von oben geerbten Logos. Auswahl, Upload und Loeschen fuehrt die
// Seite ueber useBrandAssets aus.
const props = defineProps<{
  ownLogoAssets: readonly BrandAssetRow[]
  selectableLogoAssets: readonly BrandAssetRow[]
  assetSignedUrls: Readonly<Record<string, string>>
  activeLogoAssetId: string | null
  logoLocked: boolean
  uploading: boolean
  deletingAssetId: string | null
  deleteError: string
  assetOrigin: (asset: BrandAssetRow) => string
}>()
const emit = defineEmits<{ upload: [event: Event]; toggle: [assetId: string]; remove: [assetId: string] }>()

// Alte Asset-Arten werden beim Anzeigen bewusst nicht mehr unterschieden. Die Datenmigration
// vereinheitlicht sie auf logo_primary; diese Zuordnung hält auch wiederhergestellte Altbestände
// verständlich.
const LOGO_ASSET_LABEL = 'Logo'

const inherited = computed(() =>
  props.selectableLogoAssets.filter((asset) => !props.ownLogoAssets.some((own) => own.id === asset.id)))
</script>

<template>
  <section class="card p-6">
    <h2 class="font-display text-lg font-bold">Logo</h2>
    <p v-if="logoLocked" class="mt-2 text-sm text-muted-foreground">Das Logo ist vorgegeben.</p>
    <div v-else class="mt-4 flex flex-wrap gap-2">
      <label
        class="focus-ring relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold"
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/svg+xml"
          class="sr-only"
          :disabled="uploading"
          @change="emit('upload', $event)"
        />
        <Upload :size="16" /> Logo hochladen
      </label>
    </div>
    <p v-if="ownLogoAssets.length && !activeLogoAssetId && !logoLocked" class="mt-4 text-sm font-semibold text-warning">
      Noch kein Logo ausgewählt. Wähle eins mit „Als Logo verwenden“ und speichere.
    </p>
    <div v-if="ownLogoAssets.length" class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div
        v-for="asset in ownLogoAssets"
        :key="asset.id"
        class="rounded-xl border p-2 text-center"
        :class="
          activeLogoAssetId === asset.id ? 'border-primary bg-primary/10' : 'border-[#e1e2db]'
        "
      >
        <img
          v-if="assetSignedUrls[asset.id]"
          :src="assetSignedUrls[asset.id]"
          :alt="LOGO_ASSET_LABEL"
          class="mx-auto h-12 w-12 object-contain"
        />
        <p class="mt-1 text-[9px] text-[#9aa096]">{{ LOGO_ASSET_LABEL }}</p>
        <button
          type="button"
          class="focus-ring min-h-9 w-full rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-50"
          :aria-pressed="activeLogoAssetId === asset.id"
          :disabled="logoLocked"
          @click="emit('toggle', asset.id)"
        >
          {{ activeLogoAssetId === asset.id ? 'Nicht mehr verwenden' : 'Als Logo verwenden' }}
        </button>
        <button
          type="button"
          class="focus-ring mt-1 block w-full text-[9px] text-amber-800 underline disabled:opacity-50"
          :disabled="deletingAssetId === asset.id"
          @click="emit('remove', asset.id)"
        >
          {{ deletingAssetId === asset.id ? 'Wird entfernt …' : 'löschen' }}
        </button>
      </div>
    </div>
    <p v-if="deleteError" class="mt-2 text-[11px] text-amber-800">
      {{ deleteError }}
    </p>
    <div v-if="inherited.length && !logoLocked" class="mt-4">
      <p class="text-sm font-semibold text-muted-foreground">Oder eins von oben nehmen</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="asset in inherited"
          :key="asset.id"
          type="button"
          class="focus-ring flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold"
          :class="activeLogoAssetId === asset.id ? 'border-primary bg-primary/10' : 'border-border bg-card'"
          :aria-pressed="activeLogoAssetId === asset.id"
          @click="emit('toggle', asset.id)"
        >
          <img v-if="assetSignedUrls[asset.id]" :src="assetSignedUrls[asset.id]" alt="" class="h-8 w-8 object-contain" />
          {{ assetOrigin(asset) }}
        </button>
      </div>
    </div>
  </section>
</template>
