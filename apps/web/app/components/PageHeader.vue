<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { shellAreasKey, tabsForPath } from '../modules/areas'

// Der Titel steht auf jeder Seite an derselben Stelle: Reiter und Text folgen darunter, der Rueckweg liegt
// im Rand daneben. Slots: default fuer den Satz unter dem Titel, note fuer einen Verweis darunter,
// actions fuer Knoepfe und Auswahl rechts vom Titel.
const props = defineProps<{ title: string; backTo?: string; backLabel?: string }>()
defineEmits<{ back: [] }>()

// useRoute() bleibt auf dem Pfad dieser Seite stehen, waehrend die naechste noch laedt.
const route = useRoute()
const areas = inject(shellAreasKey, undefined)
const tabs = computed(() => tabsForPath(areas?.value ?? [], route.path))
// Mit Reitern traegt der Reiter den Namen der Seite, der Titel den des Menuepunkts.
const heading = computed(() => tabs.value?.label ?? props.title)
const backClass = 'focus-ring absolute -left-5 -top-1 flex h-11 w-9 items-center rounded-lg pl-0.5 text-ink sm:-left-10 sm:w-10 sm:justify-center sm:pl-0'
</script>

<template>
  <header class="relative mb-8">
    <NuxtLink v-if="backTo" :to="backTo" :aria-label="backLabel ?? 'Zurück'" :title="backLabel ?? 'Zurück'" :class="backClass"><ArrowLeft :size="18" /></NuxtLink>
    <button v-else-if="backLabel" type="button" :aria-label="backLabel" :title="backLabel" :class="backClass" @click="$emit('back')"><ArrowLeft :size="18" /></button>
    <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <h1 class="min-w-0 font-display text-3xl font-extrabold tracking-[-.04em]">{{ heading }}</h1>
      <!-- -my-1: 44 Pixel hohe Knoepfe machen die Zeile nicht hoeher als der Titel. -->
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 sm:-my-1"><slot name="actions" /></div>
    </div>
    <PageTabs v-if="tabs" class="mt-2" :label="tabs.label" :pages="tabs.pages" />
    <p v-if="$slots.default" class="max-w-3xl text-sm text-muted-foreground" :class="tabs ? 'mt-4' : 'mt-2'"><slot /></p>
    <p v-if="$slots.note" class="mt-3 max-w-3xl text-xs text-muted-foreground"><slot name="note" /></p>
  </header>
</template>
