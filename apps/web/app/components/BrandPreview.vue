<script setup lang="ts">
import { curatedFonts, findCuratedFont, type ResolvedBrand } from '@vereinsfunk/domain'
import { deriveSidebarPalette, brandVariables } from '../utils/sidebarBrand'

// So sehen Beitrag und Knopf mit dem Entwurf der Marke aus.
const props = defineProps<{
  name: string
  brand: ResolvedBrand
  logoUrl: string
  // Eigene Ueberschriften-Schrift; leer: die kuratierte.
  fontUrl: string
}>()

const palette = computed(() => deriveSidebarPalette(props.brand.primaryColor, props.brand.accentColor))
const button = computed(() => brandVariables({ primaryColor: props.brand.primaryColor, accentColor: props.brand.accentColor })['--brand-strong']!)

const ownFamily = ref('')
watch(() => props.fontUrl, async (url) => {
  ownFamily.value = ''
  if (!url || import.meta.server) return
  const family = `vf-preview-${url.length}-${Date.now()}`
  try {
    const face = await new FontFace(family, `url("${url}")`).load()
    if (url !== props.fontUrl) return
    document.fonts.add(face)
    ownFamily.value = family
  } catch {
    // Die Vorschau zeigt dann die kuratierte Schrift.
  }
}, { immediate: true })

const fontFamily = computed(() =>
  ownFamily.value || (findCuratedFont(props.brand.displayFontKey ?? '') ?? curatedFonts[0]!).family)
</script>

<template>
  <aside aria-label="Vorschau">
    <h2 class="mb-2 text-sm font-bold text-muted-foreground">So sieht es aus</h2>
    <div class="flex flex-col gap-5 rounded-2xl p-5" :style="{ backgroundColor: palette.surface, color: palette.onSurface, fontFamily }">
      <div class="flex items-center gap-2.5">
        <img v-if="logoUrl" :src="logoUrl" alt="" class="h-10 w-10 rounded-lg bg-white object-contain p-1" />
        <strong class="min-w-0 truncate">{{ name }}</strong>
      </div>
      <span class="text-6xl font-extrabold leading-none" :style="{ color: brand.accentColor }">3:1</span>
      <span class="text-lg font-bold leading-tight">Heimsieg gegen TuS Westheim</span>
    </div>
    <div class="mt-3 flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5">
      <span class="rounded-xl px-4 py-2.5 text-sm font-bold text-white" :style="{ backgroundColor: button }">Speichern</span>
      <span class="text-sm text-muted-foreground">Beitrag und Knopf in euren Farben</span>
    </div>
  </aside>
</template>
