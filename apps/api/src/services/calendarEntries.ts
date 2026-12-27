import { ClubEventEntrySchema, FixtureEntrySchema, type ClubEventEntryInput, type FixtureEntryInput } from '@vereinsfunk/contracts'
import type { Permission } from '@vereinsfunk/authorization'
import type { ZodType } from 'zod'
import { CLUB_EVENT_COLUMNS, FIXTURE_COLUMNS, mapClubEventRow, mapFixtureRow } from '../apiMappers.js'
import { resolveScheduleDateTime } from './integrationSync.js'

// Plan 062: was ein von Hand eingetragenes Spiel und ein Termin in der Datenbank bedeuten.

type Row = Record<string, unknown>
export interface EntryKind<Input extends { departmentId: string | null; teamId: string | null }> {
  table: 'fixtures' | 'club_events'
  path: 'fixtures' | 'club-events'
  entity: 'fixture' | 'club_event'
  permission: Permission
  schema: ZodType<Input>
  columns: string
  map: (row: Row) => unknown
  /** Die Spalten zum Formular. current: die bisherige Zeile beim Bearbeiten. */
  toRow: (input: Input, current: Row | null, timeZone: string) => Row
  cancelledRow: (cancelled: boolean, current: Row) => Row
  // Wo ein Eintrag stehen kann, an dem er noch haengt.
  references: readonly { table: string; column: string }[]
}

// sv-SE schreibt "JJJJ-MM-TT hh:mm".
function localParts(value: unknown, timeZone: string): { date: string; time: string } {
  const text = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone }).format(new Date(value as string))
  return { date: text.slice(0, 10), time: text.slice(11) }
}

function instant(date: string, time: string | null, timeZone: string): string {
  const resolved = resolveScheduleDateTime(`${date}T${time ?? '00:00'}:00`, undefined, timeZone)
  if (!resolved) throw new Error('unreadable date')
  return resolved.iso
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000)
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

function fixtureRow(input: FixtureEntryInput, current: Row | null, timeZone: string): Row {
  const homeScore = input.isHome === false ? input.opponentScore : input.ownScore
  const awayScore = input.isHome === false ? input.ownScore : input.opponentScore
  const stored = current?.kickoff_at ? localParts(current.kickoff_at, timeZone) : null
  const storedTime = stored && current!.kickoff_time_confirmed ? stored.time : null
  // Unveraendert bleibt unveraendert: eine Quelle oder ein Vorschlag soll keine Aenderung sehen.
  const kickoffUnchanged = current !== null && (stored?.date ?? null) === input.date && storedTime === input.time
  // Abgesagt bleibt abgesagt: zurueck geht es nur ueber "Findet doch statt".
  const status = current?.status === 'cancelled' ? 'cancelled' : homeScore !== null ? 'played' : !current || current.status === 'played' ? 'scheduled' : current.status
  return {
    department_id: input.departmentId, team_id: input.teamId, opponent_name: input.opponentName, is_home: input.isHome, venue_name: input.venueName,
    ...(kickoffUnchanged ? {} : { kickoff_at: input.date ? instant(input.date, input.time, timeZone) : null, kickoff_time_confirmed: !input.date || input.time !== null }),
    home_score: homeScore, away_score: awayScore, status,
    ...(homeScore !== (current?.home_score ?? null) || awayScore !== (current?.away_score ?? null) ? { result_recorded_at: homeScore === null ? null : new Date().toISOString() } : {}),
  }
}

function clubEventRow(input: ClubEventEntryInput, current: Row | null, timeZone: string): Row {
  const group = { department_id: input.departmentId, team_id: input.teamId, title: input.title, location_name: input.locationName }
  if (current) {
    const start = localParts(current.starts_at, timeZone)
    // Ein Ende um Mitternacht gehoert noch zum Tag davor.
    const end = current.ends_at ? localParts(new Date(Date.parse(current.ends_at as string) - 1).toISOString(), timeZone).date : start.date
    const lastDate = end > start.date ? end : null
    const time = current.all_day ? null : start.time
    // Das Formular kennt keine Uhrzeit des Endes: unveraendert bleibt sie stehen.
    const nextLastDate = input.lastDate && input.lastDate > input.date ? input.lastDate : null
    if (start.date === input.date && time === input.time && lastDate === nextLastDate) return group
    // Gleich viele Tage mit Uhrzeit: der Termin behaelt seine Dauer.
    if (current.ends_at && time !== null && input.time !== null && !(nextLastDate && input.time === '00:00') && daysBetween(start.date, lastDate ?? start.date) === daysBetween(input.date, nextLastDate ?? input.date)) {
      const startsAt = instant(input.date, input.time, timeZone)
      const duration = Date.parse(current.ends_at as string) - Date.parse(current.starts_at as string)
      return { ...group, starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + duration).toISOString(), all_day: false }
    }
  }
  const lastDate = input.lastDate && input.lastDate > input.date ? input.lastDate : null
  return {
    ...group,
    starts_at: instant(input.date, input.time, timeZone),
    // Ein Ende um Mitternacht zaehlt zum Tag davor: ganztaegig und ab 00:00 deshalb der Folgetag.
    ends_at: lastDate ? instant(input.time === null || input.time === '00:00' ? nextDay(lastDate) : lastDate, input.time, timeZone) : null,
    all_day: input.time === null,
  }
}

/** Steht in der Zeile, was dieser zweite Versuch auch sagt? Zeitpunkte schreibt die Datenbank anders. */
export function sameEntry(row: Row, sent: Row): boolean {
  return Object.entries(sent).every(([column, value]) => {
    if (column === 'result_recorded_at') return true
    const stored = row[column] ?? null
    return column.endsWith('_at') && stored !== null && value !== null ? Date.parse(stored as string) === Date.parse(value as string) : stored === value
  })
}

export const FIXTURE_ENTRIES: EntryKind<FixtureEntryInput> = {
  table: 'fixtures', path: 'fixtures', entity: 'fixture', permission: 'fixture.manage', schema: FixtureEntrySchema, columns: FIXTURE_COLUMNS, map: mapFixtureRow,
  toRow: fixtureRow,
  cancelledRow: (cancelled, current) => ({ status: cancelled ? 'cancelled' : current.home_score === null ? 'scheduled' : 'played' }),
  references: ['composition_sessions', 'submissions', 'playerboard_veo_matches'].map((table) => ({ table, column: 'fixture_id' })),
}

export const CLUB_EVENT_ENTRIES: EntryKind<ClubEventEntryInput> = {
  table: 'club_events', path: 'club-events', entity: 'club_event', permission: 'event.manage', schema: ClubEventEntrySchema, columns: CLUB_EVENT_COLUMNS, map: mapClubEventRow,
  toRow: clubEventRow,
  cancelledRow: (cancelled) => ({ status: cancelled ? 'cancelled' : 'scheduled' }),
  references: ['composition_sessions', 'submissions'].map((table) => ({ table, column: 'club_event_id' })),
}
