import type { Ref } from 'vue'
import { calendarFromQuery, calendarToQuery, type CalendarView } from '../utils/clubCalendar'

/**
 * Monat, Tag und Art des Kalenders. Sie stehen in der Adresse, die dem Klick aber erst spaeter folgt:
 * Deshalb zaehlt hier der zuletzt gewaehlte Stand, sonst gingen beim schnellen Blaettern Klicks verloren.
 */
export function useCalendarView(currentMonth: Readonly<Ref<string>>) {
  const route = useRoute()
  const router = useRouter()
  const view = ref(calendarFromQuery(route.query, currentMonth.value))
  watch([() => route.query, currentMonth], () => { view.value = calendarFromQuery(route.query, currentMonth.value) })
  function show(change: Partial<CalendarView>) {
    view.value = { ...view.value, ...change }
    void router.replace({ query: { ...route.query, ...calendarToQuery(view.value, currentMonth.value) } })
  }
  return { view, show }
}
