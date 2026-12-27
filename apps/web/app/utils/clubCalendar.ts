import { ClubEventStatusSchema, FixtureStatusSchema, PostStatusSchema } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { localDateKey, startOfDayIso } from './memberDates'
import { fixtureScore, formatDay, matchTitle, UpcomingEventSchema, UpcomingFixtureSchema } from './startPage'

// Plan 062: was im Kalender steht, ohne Netz und ohne Vue. Tage sind "JJJJ-MM-TT", Monate "JJJJ-MM",
// beide in der Zeitzone des Vereins.

export const CalendarFixtureSchema = UpcomingFixtureSchema.extend({
  kickoff_at: z.string().nullable(),
  status: FixtureStatusSchema,
  home_score: z.int().nullable(),
  away_score: z.int().nullable(),
})
export const CalendarEventSchema = UpcomingEventSchema.extend({ ends_at: z.string().nullable(), status: ClubEventStatusSchema })
export const LinkedPostSchema = z.object({ id: z.uuid(), title: z.string(), status: PostStatusSchema, scheduled_for: z.string().nullable() })
export type CalendarFixtureRow = z.infer<typeof CalendarFixtureSchema>
export type CalendarEventRow = z.infer<typeof CalendarEventSchema>
export type LinkedPost = z.infer<typeof LinkedPostSchema>

export type CalendarFilter = 'alle' | 'spiele' | 'termine' | 'beitraege'
export interface CalendarEntry {
  key: string
  id: string
  kind: 'spiel' | 'termin' | 'beitrag'
  to: string
  // null: noch ohne Datum.
  day: string | null
  lastDay: string | null
  time: string
  title: string
  detail: string
  state: string
  isResult: boolean
  // Nur bei einem Beitrag: Tag des Spiels oder Termins, bei dem er schon als Stand steht.
  occasionDay: string | null
}

export function monthOf(date: Date, timeZone: string): string {
  return localDateKey(date, timeZone).slice(0, 7)
}

const monthStart = (month: string) => new Date(`${month}-01T00:00:00Z`)

export function shiftMonth(month: string, by: number): string {
  const start = monthStart(month)
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + by, 1)).toISOString().slice(0, 7)
}

export function monthRange(month: string, timeZone: string): { from: string; to: string } {
  return { from: startOfDayIso(`${month}-01`, timeZone), to: startOfDayIso(`${shiftMonth(month, 1)}-01`, timeZone) }
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthStart(month))
}

export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day))
}

const timeOf = (value: string, timeZone: string) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(value))
const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')
const STATUS_WORDS: Readonly<Record<string, string>> = { cancelled: 'Abgesagt', postponed: 'Verschoben' }

/** Stand der Beitraege zu einem Spiel oder Termin in einem Wort; was noch bevorsteht, geht vor. */
export function occasionState(posts: readonly Pick<LinkedPost, 'status'>[]): string {
  const has = (...statuses: LinkedPost['status'][]) => posts.some((post) => statuses.includes(post.status))
  if (has('scheduled', 'publishing')) return 'Beitrag geplant'
  if (has('failed')) return 'Beitrag nicht erschienen'
  if (has('published', 'partially_published')) return 'Beitrag veröffentlicht'
  return posts.some((post) => post.status !== 'cancelled') ? 'Beitrag in Arbeit' : ''
}

interface EntryContext {
  timeZone: string
  posts: readonly LinkedPost[]
  groupName?: string | null
}

export function fixtureResult(row: Pick<CalendarFixtureRow, 'is_home' | 'home_score' | 'away_score'>): string {
  if (row.home_score === null || row.away_score === null) return ''
  return fixtureScore({ is_home: row.is_home ?? true, home_score: row.home_score, away_score: row.away_score })
}

export function fixtureEntry(row: CalendarFixtureRow, { timeZone, posts, groupName }: EntryContext): CalendarEntry {
  const day = row.kickoff_at && localDateKey(new Date(row.kickoff_at), timeZone)
  const result = fixtureResult(row)
  return {
    key: `spiel:${row.id}`, id: row.id, kind: 'spiel', to: `/kalender/spiel/${row.id}`, day, lastDay: day,
    time: !row.kickoff_at ? '' : row.kickoff_time_confirmed ? timeOf(row.kickoff_at, timeZone) : 'offen',
    title: matchTitle({ ...row, own_team_label: row.own_team_label ?? groupName ?? null }),
    detail: line(STATUS_WORDS[row.status], row.is_home !== null && (row.is_home ? 'Heimspiel' : 'Auswärtsspiel'), row.venue_name),
    state: result || occasionState(posts), isResult: Boolean(result), occasionDay: null,
  }
}

export function eventEntry(row: CalendarEventRow, { timeZone, posts, groupName }: EntryContext): CalendarEntry {
  const day = localDateKey(new Date(row.starts_at), timeZone)
  // Ein Ende um Mitternacht gehoert noch zum Tag davor.
  const end = row.ends_at && localDateKey(new Date(Date.parse(row.ends_at) - 1), timeZone)
  const lastDay = end && end > day ? end : day
  return {
    key: `termin:${row.id}`, id: row.id, kind: 'termin', to: `/kalender/termin/${row.id}`, day, lastDay,
    time: row.all_day ? '' : timeOf(row.starts_at, timeZone), title: row.title,
    detail: line(STATUS_WORDS[row.status], lastDay !== day && `Bis ${formatDay(lastDay, timeZone)}`, groupName, row.location_name),
    state: occasionState(posts), isResult: false, occasionDay: null,
  }
}

export function postEntry(post: LinkedPost, { timeZone, occasionDay }: { timeZone: string; occasionDay: string | null }): CalendarEntry {
  const day = post.scheduled_for && localDateKey(new Date(post.scheduled_for), timeZone)
  return {
    key: `beitrag:${post.id}`, id: post.id, kind: 'beitrag', to: `/beitraege/${post.id}`, day, lastDay: day,
    time: post.scheduled_for ? timeOf(post.scheduled_for, timeZone) : '', title: post.title || 'Beitrag ohne Titel',
    detail: occasionState([post]), state: '', isResult: false, occasionDay,
  }
}

const FILTER_KINDS: Readonly<Record<Exclude<CalendarFilter, 'alle'>, CalendarEntry['kind']>> = { spiele: 'spiel', termine: 'termin', beitraege: 'beitrag' }
const matches = (entry: CalendarEntry, filter: CalendarFilter) => filter === 'alle' || entry.kind === FILTER_KINDS[filter]
// Ohne Uhrzeit: ganztaegige Termine zuerst, Spiele mit offener Anstosszeit zuletzt.
const byTime = (a: CalendarEntry, b: CalendarEntry) => a.day!.localeCompare(b.day!) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title, 'de')

/** Die sichtbaren Tage; im laufenden Monat ab heute, mit der Zahl der Eintraege davor. */
export function calendarDays(
  entries: readonly CalendarEntry[],
  view: { filter: CalendarFilter; day: string | null; today: string; showPast: boolean; isPastMonth?: boolean },
): { days: { day: string; entries: CalendarEntry[] }[]; pastCount: number } {
  const { filter, day, today } = view
  const dated = entries.filter((entry) => entry.day && matches(entry, filter)).filter((entry) => {
    if (day) return entry.day! <= day && day <= entry.lastDay! && entry.occasionDay !== day
    return filter === 'beitraege' || !entry.occasionDay
  }).sort(byTime)
  const past = day || view.showPast || view.isPastMonth ? [] : dated.filter((entry) => entry.lastDay! < today)
  const shown = dated.filter((entry) => !past.includes(entry))
  const days = [...new Set(shown.map((entry) => entry.day!))]
  return { days: days.map((value) => ({ day: value, entries: shown.filter((entry) => entry.day === value) })), pastCount: past.length }
}

export function markedDays(entries: readonly CalendarEntry[], filter: CalendarFilter, month: string): Set<string> {
  const marked = entries.filter((entry) => entry.day && matches(entry, filter))
  return new Set(daysOfMonth(month).filter((day) => marked.some((entry) => entry.day! <= day && day <= entry.lastDay!)))
}

export function daysOfMonth(month: string): string[] {
  const length = new Date(monthStart(shiftMonth(month, 1)).getTime() - 1).getUTCDate()
  return Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`)
}

/** Leere Felder vor dem Ersten; die Woche beginnt am Montag. */
export const blanksBefore = (month: string): number => (monthStart(month).getUTCDay() + 6) % 7

export interface CalendarView {
  month: string
  day: string | null
  filter: CalendarFilter
}

/** Monat, Tag und Filter stehen in der Adresse, damit "Zurueck" dieselbe Ansicht zeigt. */
export function calendarFromQuery(query: Readonly<Record<string, unknown>>, currentMonth: string): CalendarView {
  const month = typeof query.monat === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.monat) ? query.monat : currentMonth
  const day = typeof query.tag === 'string' && daysOfMonth(month).includes(query.tag) ? query.tag : null
  const filter = typeof query.art === 'string' && query.art in FILTER_KINDS ? query.art as CalendarFilter : 'alle'
  return { month, day, filter }
}

export function calendarToQuery({ month, day, filter }: CalendarView, currentMonth: string) {
  return { monat: month === currentMonth ? undefined : month, tag: day ?? undefined, art: filter === 'alle' ? undefined : filter }
}
