<script setup lang="ts">
// Plan 021: derselbe Balken wird an mehreren Stellen gebraucht (Speicher/Kontingente auf
// /einstellungen/tarif, Speicher je Abteilung/Team auf /struktur) -- hier einmal extrahiert statt
// dreifach kopiert, nach dem Vorbild des bisher unextrahierten Balkens in auswertung.vue.
const props = defineProps<{
  label: string
  used: number
  max: number | null
  formatValue?: (value: number) => string
}>()

const format = (value: number) => (props.formatValue ? props.formatValue(value) : new Intl.NumberFormat('de-DE').format(value))
const percentage = computed(() => (props.max === null ? 0 : Math.min(100, (props.used / props.max) * 100)))
const overLimit = computed(() => props.max !== null && props.used > props.max)
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:flex-nowrap">
    <span class="min-w-0 flex-1 truncate sm:w-36 sm:flex-none text-xs font-semibold text-ink">{{ label }}</span>
    <div v-if="max !== null" class="order-last h-2.5 w-full overflow-hidden sm:order-none sm:w-auto sm:flex-1 rounded-full bg-[#eceee7]">
      <div class="h-full rounded-full" :class="overLimit ? 'bg-red-600' : 'bg-forest'" :style="{ width: `${percentage}%` }" />
    </div>
    <span v-else class="text-xs sm:flex-1 text-[#9aa096]">unbegrenzt</span>
    <span class="shrink-0 text-right sm:w-28 text-xs font-bold text-ink">
      {{ format(used) }}<template v-if="max !== null"> / {{ format(max) }}</template>
    </span>
  </div>
</template>
