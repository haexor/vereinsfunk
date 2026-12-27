<script setup lang="ts">
import { AlertTriangle } from '@lucide/vue'
import { primaryReadability } from '../utils/sidebarBrand'

type ColorField = 'primaryColor' | 'accentColor'

// Die zwei Farben der Gruppe mit Lesbarkeitspruefung. Aenderungen gehen an die Seite, der der
// Formularzustand gehoert (useBrandPageData).
const props = defineProps<{
  colors: Readonly<Record<ColorField, string>>
  // Was die Gruppe selbst festgelegt hat; beim Verein immer beide.
  own: Readonly<Record<ColorField, boolean>>
  locked: ReadonlySet<string>
  // Name der Ebene darueber; leer beim Verein.
  parentName: string
}>()
const emit = defineEmits<{ change: [field: ColorField, value: string | null] }>()

const FIELDS: readonly { key: ColorField; label: string; help: string }[] = [
  { key: 'primaryColor', label: 'Hauptfarbe', help: 'Flächen und Knöpfe' },
  { key: 'accentColor', label: 'Akzentfarbe', help: 'Ergebnisse und Hervorhebungen' },
]

// Schrift auf Marken- und Akzentflaechen waehlt die App selbst passend. Nur Knoepfe haben feste weisse
// Schrift; dort entscheidet die Hauptfarbe, ob die Marke zu sehen ist.
const readability = computed(() => primaryReadability(props.colors.primaryColor))
</script>

<template>
  <section class="card p-6" aria-labelledby="colors-heading">
    <h2 id="colors-heading" class="font-display text-lg font-bold">Farben</h2>
    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <div v-for="field in FIELDS" :key="field.key">
        <label class="flex items-center gap-3.5 text-sm">
          <input
            type="color"
            class="focus-ring h-14 w-14 shrink-0 cursor-pointer rounded-xl border border-border bg-card p-1 disabled:cursor-default disabled:opacity-50"
            :value="colors[field.key]"
            :disabled="locked.has(field.key)"
            @input="emit('change', field.key, ($event.target as HTMLInputElement).value)"
          />
          <span>
            <strong class="block">{{ field.label }}</strong>
            <span class="text-muted-foreground">{{ locked.has(field.key) ? 'Ist vorgegeben' : parentName && !own[field.key] ? `Wie ${parentName}` : field.help }}</span>
          </span>
        </label>
        <button
          v-if="parentName && own[field.key] && !locked.has(field.key)"
          type="button"
          class="focus-ring mt-1 min-h-9 text-sm font-semibold underline"
          @click="emit('change', field.key, null)"
        >
          Wieder wie {{ parentName }}
        </button>
      </div>
    </div>
    <div v-if="!readability.isReadable" class="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-warning/10 p-4 text-sm">
      <AlertTriangle :size="16" class="shrink-0 text-warning" />
      <span class="min-w-48 flex-1">Weiße Schrift ist auf dieser Hauptfarbe schwer lesbar. Knöpfe erscheinen deshalb dunkel.</span>
      <button
        v-if="readability.suggestion && !locked.has('primaryColor')"
        type="button"
        class="focus-ring inline-flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 font-semibold"
        @click="emit('change', 'primaryColor', readability.suggestion)"
      >
        <span class="h-6 w-6 rounded-md" aria-hidden="true" :style="{ backgroundColor: readability.suggestion }" />
        Dunkleren Ton nehmen
      </button>
    </div>
  </section>
</template>
