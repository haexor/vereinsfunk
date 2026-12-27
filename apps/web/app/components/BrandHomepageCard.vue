<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import type { BrandWebsiteAnalysisResult } from '@vereinsfunk/contracts'

// Homepage-Adresse und Fundstuecke der Erkennung. Nichts davon gilt, bevor jemand es uebernimmt
// und speichert; der Lauf selbst bleibt auf der Seite.
const props = defineProps<{
  locked: boolean
  running: boolean
  busy: boolean
  errorMessage: string
  found: BrandWebsiteAnalysisResult | null
  detectedFontNotice: string
  // Schriftpaar, das "Uebernehmen" mit einstellt; leer: die Schrift bleibt.
  suggestedFont: string
}>()
const url = defineModel<string>('url', { required: true })
const emit = defineEmits<{ search: []; take: [logoIndex: number | null]; dismiss: [] }>()

const chosenLogo = ref(0)
watch(() => props.found, () => { chosenLogo.value = 0 })
</script>

<template>
  <section class="card p-6" aria-labelledby="homepage-heading">
    <h2 id="homepage-heading" class="font-display text-lg font-bold">Von eurer Homepage übernehmen</h2>
    <p class="mt-1 text-sm text-muted-foreground">Wir suchen dort nach Logo und Farben. Du entscheidest, was davon passt.</p>
    <form class="mt-4 flex flex-wrap items-end gap-3" @submit.prevent="emit('search')">
      <label class="min-w-56 flex-1 text-sm font-bold">
        Adresse
        <input v-model="url" type="url" placeholder="https://euer-verein.de" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal disabled:opacity-50" :disabled="locked" />
      </label>
      <button type="submit" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold disabled:opacity-50" :disabled="locked || running || busy || !url.trim()">
        <LoaderCircle v-if="running" :size="16" class="animate-spin" />{{ running ? 'Wir suchen …' : 'Vorschläge holen' }}
      </button>
    </form>
    <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-destructive">{{ errorMessage }}</p>
    <div v-if="found" class="mt-5 border-t border-border pt-4">
      <p class="text-sm font-bold">Das haben wir gefunden</p>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <button
          v-for="(candidate, index) in found.logoCandidates"
          :key="candidate.signedUrl"
          type="button"
          class="focus-ring rounded-2xl border-2 bg-white p-2"
          :class="chosenLogo === index ? 'border-primary' : 'border-transparent'"
          :aria-pressed="chosenLogo === index"
          :aria-label="`Gefundenes Logo ${index + 1}`"
          @click="chosenLogo = index"
        >
          <img :src="candidate.signedUrl" alt="" class="h-14 w-14 object-contain" />
        </button>
        <span class="flex gap-1.5" role="img" :aria-label="`Gefundene Farben ${found.primaryColor} und ${found.accentColor}`">
          <span class="h-11 w-11 rounded-xl border border-border" :style="{ backgroundColor: found.primaryColor }" />
          <span class="h-11 w-11 rounded-xl border border-border" :style="{ backgroundColor: found.accentColor }" />
        </span>
      </div>
      <p v-if="suggestedFont" class="mt-3 text-sm">Schrift: <strong>{{ suggestedFont }}</strong></p>
      <p v-if="detectedFontNotice" class="mt-3 text-sm text-muted-foreground">{{ detectedFontNotice }}</p>
      <div class="mt-4 flex flex-wrap gap-2">
        <button type="button" class="focus-ring min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-white disabled:opacity-50" :disabled="busy" @click="emit('take', found.logoCandidates.length ? chosenLogo : null)">Übernehmen</button>
        <button type="button" class="focus-ring min-h-11 rounded-xl px-4 text-sm font-semibold" @click="emit('dismiss')">Passt nicht</button>
      </div>
    </div>
  </section>
</template>
