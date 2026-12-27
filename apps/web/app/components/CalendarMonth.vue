<script setup lang="ts">
import { blanksBefore, dayLabel, daysOfMonth } from '../utils/clubCalendar'

// Kleiner Monat zum Springen: Ein Punkt heisst, dass an dem Tag etwas steht.
defineProps<{ month: string; marked: ReadonlySet<string>; today: string }>()
const selected = defineModel<string | null>({ required: true })
</script>

<template>
  <div class="card p-4" role="group" aria-label="Tag wählen">
    <div class="grid grid-cols-7 gap-0.5 text-center">
      <span v-for="day in ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']" :key="day" class="pb-1 text-xs text-muted-foreground" aria-hidden="true">{{ day }}</span>
      <span v-for="blank in blanksBefore(month)" :key="`leer-${blank}`" />
      <button
        v-for="day in daysOfMonth(month)"
        :key="day"
        type="button"
        class="focus-ring flex h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-sm tabular-nums transition"
        :class="[selected === day ? 'bg-primary text-white' : day === today ? 'bg-muted text-ink' : 'text-ink hover:bg-hover', marked.has(day) || day === today ? 'font-bold' : '']"
        :aria-pressed="selected === day"
        :aria-label="`${dayLabel(day)}${marked.has(day) ? ', mit Einträgen' : ''}`"
        @click="selected = selected === day ? null : day"
      >
        {{ Number(day.slice(8)) }}
        <span aria-hidden="true" class="h-1.5 w-1.5 rounded-full" :class="!marked.has(day) ? '' : selected === day ? 'bg-white' : 'bg-primary'" />
      </button>
    </div>
    <button v-if="selected" type="button" class="focus-ring mt-3 min-h-11 w-full rounded-xl bg-muted px-4 text-sm font-semibold" @click="selected = null">Ganzen Monat zeigen</button>
  </div>
</template>
