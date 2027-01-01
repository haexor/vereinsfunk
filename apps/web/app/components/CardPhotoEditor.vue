<script setup lang="ts">
import type { CardPhoto, CardPhotoPlacement } from '@vereinsfunk/contracts'
import { ImagePlus, UserRound } from '@lucide/vue'
import { cardErrorMessage } from '../utils/cardContent'
import { prepareCardPhoto, type PreparedPhoto } from '../utils/cardPhoto'

// Foto einer Karte: waehlen, freistellen, Groesse und Lage. Verschieben geht auch direkt auf der Karte.
const props = defineProps<{
  photos: readonly CardPhoto[]
  allowed: boolean
  personName: string
  // Seite der Einwilligung, nur fuer Personen, die sie eintragen duerfen.
  consentTo?: string | undefined
  // Laedt das Foto hoch und setzt es auf die Karte.
  upload: (photo: PreparedPhoto) => Promise<void>
}>()
// busy: Ein neues Foto ist noch nicht auf der Karte.
const emit = defineEmits<{ busy: [isBusy: boolean] }>()
const placement = defineModel<CardPhotoPlacement | null>({ required: true })

const step = ref<'cutout' | 'upload' | null>(null)
watch(step, (now) => emit('busy', now !== null), { flush: 'sync' })
const errorMessage = ref('')
const cutoutFailed = ref(false)
const leaving = new AbortController()
onBeforeUnmount(() => leaving.abort())

const selected = computed(() => props.photos.find((photo) => photo.id === placement.value?.photoId) ?? null)

function choose(photo: CardPhoto) {
  if (photo.id !== placement.value?.photoId) placement.value = { photoId: photo.id, useCutout: photo.cutoutUrl !== null, x: 0, y: 0, scale: 1 }
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Damit sich dieselbe Datei noch einmal waehlen laesst.
  input.value = ''
  if (!file || step.value) return
  errorMessage.value = ''
  cutoutFailed.value = false
  step.value = 'cutout'
  try {
    const prepared = await prepareCardPhoto(file, leaving.signal)
    step.value = 'upload'
    await props.upload(prepared)
    cutoutFailed.value = prepared.cutout === null
  } catch (error) {
    if (!leaving.signal.aborted) errorMessage.value = cardErrorMessage(error, 'Das Foto konnte nicht hochgeladen werden. Versuche es noch einmal.')
  } finally {
    step.value = null
  }
}

const sliders = [
  { key: 'scale', label: 'Größe', min: 20, max: 300, factor: 100 },
  { key: 'x', label: 'Nach links und rechts', min: -600, max: 600, factor: 1 },
  { key: 'y', label: 'Nach oben und unten', min: -800, max: 800, factor: 1 },
] as const

function slide(slider: (typeof sliders)[number], value: number[] | undefined) {
  if (value && placement.value) placement.value = { ...placement.value, [slider.key]: value[0]! / slider.factor }
}
const isMoved = computed(() => placement.value && (placement.value.x !== 0 || placement.value.y !== 0 || placement.value.scale !== 1))
</script>

<template>
  <section class="card p-5 sm:p-6" aria-labelledby="photo-heading">
    <h2 id="photo-heading" class="font-display text-lg font-bold">Foto</h2>
    <template v-if="!allowed">
      <p class="mt-2 text-sm text-muted-foreground">Für {{ personName }} liegt keine gültige Einwilligung für Fotos vor. Die Karte zeigt deshalb eine Figur ohne Gesicht.</p>
      <ShadcnButton v-if="consentTo" as-child variant="outline" class="mt-3 min-h-11"><NuxtLink :to="consentTo">Zur Einwilligung</NuxtLink></ShadcnButton>
    </template>
    <template v-else>
      <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Foto wählen">
        <button
          type="button" class="focus-ring grid h-20 w-16 place-items-center rounded-xl border-2 text-muted-foreground" :class="placement ? 'border-border' : 'border-primary bg-primary/10 text-ink'"
          :aria-pressed="!placement" aria-label="Ohne Foto" @click="placement = null"
        ><UserRound :size="24" /></button>
        <button
          v-for="(photo, index) in photos" :key="photo.id" type="button" class="focus-ring h-20 w-16 overflow-hidden rounded-xl border-2 bg-muted"
          :class="photo.id === placement?.photoId ? 'border-primary' : 'border-border'" :aria-pressed="photo.id === placement?.photoId" :aria-label="`Foto ${index + 1}`" @click="choose(photo)"
        ><img :src="photo.cutoutUrl ?? photo.url" alt="" class="h-full w-full object-cover object-top"></button>
        <label class="focus-within:ring-2 focus-within:ring-primary flex h-20 cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 text-sm font-semibold hover:bg-hover" :class="step && 'pointer-events-none opacity-60'">
          <ImagePlus :size="18" /> Neues Foto
          <input type="file" accept="image/*" class="sr-only" :disabled="step !== null" @change="onFile">
        </label>
      </div>
      <p v-if="step" role="status" class="mt-3 text-sm text-muted-foreground">{{ step === 'cutout' ? 'Der Hintergrund wird entfernt. Beim ersten Mal dauert das etwas länger. Das Foto bleibt dabei auf deinem Gerät.' : 'Das Foto wird gespeichert …' }}</p>
      <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-destructive">{{ errorMessage }}</p>
      <p v-if="cutoutFailed" class="mt-3 text-sm text-warning">Auf diesem Gerät ließ sich der Hintergrund nicht entfernen. Du siehst das ganze Foto. Ein Bild, das schon keinen Hintergrund hat, funktioniert auch.</p>

      <div v-if="placement && selected" class="mt-5 grid gap-4">
        <div v-if="selected.cutoutUrl" class="flex flex-wrap gap-2" role="group" aria-label="Hintergrund">
          <button
            v-for="option in [{ value: true, label: 'Ohne Hintergrund' }, { value: false, label: 'Ganzes Foto' }]" :key="option.label" type="button"
            class="focus-ring min-h-11 rounded-xl border px-4 text-sm font-semibold" :class="placement.useCutout === option.value ? 'border-primary bg-primary/10 text-ink' : 'border-border text-muted-foreground'"
            :aria-pressed="placement.useCutout === option.value" @click="placement = { ...placement, useCutout: option.value }"
          >{{ option.label }}</button>
        </div>
        <div v-for="slider in sliders" :key="slider.key">
          <span class="mb-2 block text-sm">{{ slider.label }}</span>
          <ShadcnSlider
            :aria-label="slider.label" class="min-h-6" :min="slider.min" :max="slider.max" :step="5" :model-value="[Math.round(placement[slider.key] * slider.factor)]"
            @update:model-value="(value: number[] | undefined) => slide(slider, value)"
          />
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <p class="flex-1 text-xs text-muted-foreground">Du kannst das Foto auch auf der Karte verschieben.</p>
          <ShadcnButton v-if="isMoved" type="button" variant="ghost" class="min-h-11" @click="placement = { ...placement, x: 0, y: 0, scale: 1 }">Zurücksetzen</ShadcnButton>
        </div>
      </div>
    </template>
  </section>
</template>
