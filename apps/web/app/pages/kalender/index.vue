<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { calendarDays, markedDays, monthLabel, monthOf, shiftMonth, type CalendarFilter } from '../../utils/clubCalendar'
import { manageableGroups } from '../../utils/calendarEntry'
import { localDateKey } from '../../utils/memberDates'

// Plan 062: was in der gewaehlten Gruppe ansteht, nach Tagen. Beitraege gehoeren zu Social Media und
// erscheinen nur, wenn das Modul hier wirkt.
const activeScope = await useActiveScope()
const { organizationTimezone: timezone } = activeScope
const { entries: moduleEntries, isEnabled: isModuleEnabled } = await useScopeModules()
const withPosts = computed(() => isModuleEnabled('social_media'))

const mayAdd = computed(() => (['fixture.manage', 'event.manage'] as const).some((permission) => activeScope.organization.value && manageableGroups(activeScope.organization.value, moduleEntries.value, permission).length))
const addTo = computed(() => ({ path: '/kalender/eintragen', query: { tag: view.value.day ?? undefined, art: view.value.filter === 'termine' ? 'termine' : undefined } }))
const today = computed(() => localDateKey(new Date(), timezone.value))
const currentMonth = computed(() => monthOf(new Date(), timezone.value))
const { view, show } = useCalendarView(currentMonth)
const showPast = ref(false)
const month = computed(() => view.value.month)
const filter = computed<CalendarFilter>({ get: () => (view.value.filter === 'beitraege' && !withPosts.value ? 'alle' : view.value.filter), set: (value) => show({ filter: value }) })
const day = computed<string | null>({ get: () => view.value.day, set: (value) => show({ day: value }) })
function changeMonth(by: number) {
  showPast.value = false
  show({ month: shiftMonth(month.value, by), day: null })
}

const { entries, undated, loading, failed, ready } = useClubCalendar(activeScope, month, withPosts)
await ready

const list = computed(() => calendarDays(entries.value, { filter: filter.value, day: day.value, today: today.value, showPast: showPast.value, isPastMonth: month.value < currentMonth.value }))
const marked = computed(() => markedDays(entries.value, filter.value, month.value))
// Nur dort, wo man nach dem Kommenden sieht.
const openMatches = computed(() => (month.value === currentMonth.value && !day.value && (filter.value === 'alle' || filter.value === 'spiele') ? undated.value : []))
const options = computed(() => [
  { value: 'alle' as const, label: 'Alle' },
  { value: 'spiele' as const, label: 'Spiele' },
  { value: 'termine' as const, label: 'Termine' },
  ...(withPosts.value ? [{ value: 'beitraege' as const, label: 'Beiträge' }] : []),
])
const emptyText = computed(() => {
  if (day.value) return 'An diesem Tag steht nichts an.'
  const what = { alle: 'nichts', spiele: 'kein Spiel', termine: 'kein Termin', beitraege: 'kein Beitrag' }[filter.value]
  return month.value < currentMonth.value ? `In diesem Monat stand ${what} an.` : `In diesem Monat steht ${what} ${list.value.pastCount ? 'mehr ' : ''}an.`
})
</script>

<template>
  <div>
    <PageHeader title="Kalender">
      {{ withPosts ? 'Spiele, Termine und geplante Beiträge.' : 'Spiele und Termine.' }}
      <template v-if="mayAdd" #actions>
        <NuxtLink :to="addTo" class="focus-ring inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-white">Eintragen</NuxtLink>
      </template>
    </PageHeader>

    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div class="min-w-0">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div class="-ml-3 flex items-center">
            <button type="button" class="focus-ring grid h-11 w-11 place-items-center rounded-xl" aria-label="Vorheriger Monat" @click="changeMonth(-1)"><ChevronLeft :size="20" /></button>
            <!-- Feste Breite, damit die Pfeile beim Blaettern stehen bleiben. -->
            <h2 class="min-w-40 text-center font-display text-lg font-bold" aria-live="polite">{{ monthLabel(month) }}</h2>
            <button type="button" class="focus-ring grid h-11 w-11 place-items-center rounded-xl" aria-label="Nächster Monat" @click="changeMonth(1)"><ChevronRight :size="20" /></button>
          </div>
          <ListFilterBar v-model:filter="filter" :options="options" />
        </div>

        <p v-if="failed" role="alert" class="card p-5 text-sm text-destructive">Der Kalender konnte nicht geladen werden. Bitte lade die Seite neu.</p>
        <p v-else-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Kalender wird geladen …</p>
        <template v-else>
          <button v-if="day" type="button" class="focus-ring mb-3 min-h-11 rounded-lg text-sm font-semibold underline underline-offset-4 lg:hidden" @click="day = null">Ganzen Monat zeigen</button>
          <button v-if="list.pastCount" type="button" class="focus-ring mb-3 min-h-11 rounded-lg text-sm font-semibold underline underline-offset-4" @click="showPast = true">
            Vor heute: {{ list.pastCount === 1 ? 'ein Eintrag' : `${list.pastCount} Einträge` }}
          </button>
          <CalendarDayList v-if="list.days.length" :days="list.days" :today="today" />
          <EmptyState v-else class="card">{{ emptyText }}</EmptyState>
          <section v-if="openMatches.length" class="mt-6" aria-labelledby="undated-heading">
            <h3 id="undated-heading" class="mb-2 text-sm font-bold text-muted-foreground">Noch ohne Datum</h3>
            <ul class="card divide-y divide-border overflow-hidden">
              <li v-for="entry in openMatches" :key="entry.key"><ListRow :title="entry.title" :detail="entry.detail" :action="entry.state" :to="entry.to" /></li>
            </ul>
          </section>
        </template>
      </div>
      <CalendarMonth v-model="day" class="hidden lg:block" :month="month" :marked="marked" :today="today" />
    </div>
  </div>
</template>
