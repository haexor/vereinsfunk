<script setup lang="ts">
import { dayLabel, type CalendarEntry } from '../utils/clubCalendar'

// Eintraege nach Tagen. Jede Zeile fuehrt zum Spiel, Termin oder Beitrag.
defineProps<{ days: readonly { day: string; entries: readonly CalendarEntry[] }[]; today: string }>()
</script>

<template>
  <div class="grid gap-6">
    <section v-for="{ day, entries } in days" :key="day" :aria-labelledby="`day-${day}`">
      <h3 :id="`day-${day}`" class="mb-2 text-sm font-bold" :class="day === today ? 'text-ink' : 'text-muted-foreground'">{{ day === today ? 'Heute, ' : '' }}{{ dayLabel(day) }}</h3>
      <ul class="card divide-y divide-border overflow-hidden">
        <li v-for="entry in entries" :key="entry.key">
          <ListRow :title="entry.title" :detail="entry.detail" :to="entry.to">
            <span class="w-11 shrink-0 text-sm font-bold tabular-nums">{{ entry.time }}</span>
            <template v-if="entry.state" #action><span :class="entry.isResult ? 'font-display text-xl font-extrabold tabular-nums' : 'block max-w-24 text-right text-xs sm:max-w-none sm:text-sm'">{{ entry.state }}</span></template>
          </ListRow>
        </li>
      </ul>
    </section>
  </div>
</template>
