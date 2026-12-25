<script setup lang="ts">
import { LockKeyhole } from '@lucide/vue'
import type { ShellArea, ShellPage } from '../modules/areas'

withDefaults(
  defineProps<{
    // Flaeche der Hauptleiste ab lg (Klassen mit lg:): Vereinsmarke oder Produktfarbe. Auf dem
    // Telefon bleibt sie neutral, weil Safari ihre Farbe hinter seiner Adressleiste fortsetzt.
    surfaceClass: string
    // Steht die Flaeche schon beim ersten Bild fest? Sonst bleibt der Platzhalter neutral.
    surfaceKnown?: boolean
    // Breite des Inhaltsrahmens.
    contentClass?: string
    areas: readonly ShellArea[]
    activeArea: ShellArea | null
    // Beschriftung des aktiven Menuepunkts im Bereich.
    activeItem: string | null
    // Reiter der Unterseiten; leer, wenn es keine gibt.
    tabs?: readonly ShellPage[]
  }>(),
  { surfaceKnown: true, contentClass: 'max-w-[1280px]', tabs: () => [] },
)
</script>

<template>
  <!--
    Authenticated session and scope data are intentionally only available in the browser.
    Rendering the shell on the server would therefore produce an empty sidebar and page,
    which differs from the first client render and causes Vue hydration mismatches.
  -->
  <ClientOnly>
    <div class="min-h-screen bg-oat lg:flex lg:h-screen lg:overflow-hidden" :class="{ 'pb-16 lg:pb-0': areas.length > 1 }">
      <!-- Hauptleiste: links, auf dem Telefon unten. Mit nur einem Bereich gibt es dort nichts zu wechseln. -->
      <div
        class="fixed inset-x-0 bottom-0 z-30 h-16 border-t border-border bg-card text-ink lg:static lg:border-t-0 lg:flex lg:h-screen lg:w-28 lg:shrink-0 lg:flex-col lg:overflow-y-auto"
        :class="[surfaceClass, { 'hidden lg:flex': areas.length < 2 }]"
      >
        <div v-if="$slots.logo" class="hidden justify-center pt-4 lg:flex"><slot name="logo" /></div>
        <nav aria-label="Bereiche" class="flex h-full gap-1 p-1.5 lg:h-auto lg:flex-col lg:gap-2 lg:p-2 lg:pt-5">
          <NuxtLink
            v-for="area in areas"
            :key="area.key"
            :to="area.to"
            class="focus-ring flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 text-xs font-semibold transition lg:min-h-16 lg:flex-none lg:gap-1"
            :class="area.key === activeArea?.key ? 'border-current/30 bg-brand text-on-brand lg:bg-brand-accent lg:text-on-brand-accent' : 'border-transparent hover:bg-current/10'"
            :aria-current="area.key === activeArea?.key ? 'true' : undefined"
          >
            <span class="relative">
              <component :is="area.icon" :size="21" />
              <LockKeyhole v-if="area.locked" :size="13" :stroke-width="2.5" class="absolute -right-3.5 -top-1.5" aria-hidden="true" />
            </span>
            <span class="max-w-full truncate">{{ area.label }}<span v-if="area.locked" class="sr-only">, nicht im Tarif</span></span>
          </NuxtLink>
        </nav>
      </div>

      <div class="flex min-w-0 flex-1 flex-col lg:h-screen">
        <header class="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-oat px-3 lg:px-6">
          <slot name="topbar" />
        </header>
        <div class="min-h-0 flex-1 lg:flex">
          <AreaMenu
            v-if="activeArea && activeArea.menu.length > 1"
            :key="activeArea.key"
            :heading="activeArea.label"
            :items="activeArea.menu"
            :active-label="activeItem"
          />
          <!-- relative: absolut positionierte Inhalte (sr-only, versteckte Datei-Inputs) muessen in
               main bleiben; sonst verlaengern sie das Dokument und die Shell scrollt als Ganzes. -->
          <main class="relative min-w-0 flex-1 lg:overflow-y-auto">
            <div class="mx-auto w-full px-5 py-8 sm:px-10" :class="contentClass">
              <PageTabs v-if="tabs.length && activeItem" :label="activeItem" :pages="tabs" />
              <slot />
            </div>
          </main>
        </div>
      </div>
      <slot name="overlay" />
    </div>
    <template #fallback>
      <div class="min-h-screen bg-oat lg:flex">
        <div
          v-if="surfaceKnown"
          class="fixed inset-x-0 bottom-0 h-16 border-t border-border bg-card lg:static lg:border-t-0 lg:h-auto lg:w-28 lg:shrink-0"
          :class="surfaceClass"
        />
        <main
          class="grid min-h-[calc(100vh-4rem)] flex-1 place-items-center px-5 text-sm text-muted-foreground"
          aria-busy="true"
        >
          Anwendung wird geladen …
        </main>
      </div>
    </template>
  </ClientOnly>
</template>
