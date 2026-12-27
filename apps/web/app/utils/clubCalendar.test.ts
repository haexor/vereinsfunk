import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  calendarDays, calendarFromQuery, calendarToQuery, eventEntry, fixtureEntry, markedDays, monthOf, monthRange, occasionState, postEntry, shiftMonth,
  type CalendarEventRow, type CalendarFixtureRow, type LinkedPost,
} from './clubCalendar'

const TZ = 'Europe/Berlin'
const id = (n: number) => `10000000-1000-4000-8000-${String(n).padStart(12, '0')}`
const fixture = (over: Partial<CalendarFixtureRow> = {}): CalendarFixtureRow => ({
  id: id(1), department_id: id(90), team_id: id(91), opponent_name: 'SC Lindenthal', own_team_label: 'U15', kickoff_at: '2027-03-13T10:00:00+00:00',
  kickoff_time_confirmed: true, venue_name: 'Sportpark Nord', is_home: true, status: 'scheduled', home_score: null, away_score: null, ...over,
})
const event = (over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: id(2), department_id: null, team_id: null, title: 'Jahreshauptversammlung', starts_at: '2027-03-19T18:30:00+00:00', ends_at: null, all_day: false,
  location_name: 'Vereinsheim', status: 'scheduled', ...over,
})
const post = (over: Partial<LinkedPost> = {}): LinkedPost => ({ id: id(3), title: 'Vorschau', status: 'scheduled', scheduled_for: '2027-03-12T16:00:00+00:00', publications: ['queued'], ...over })

// Ob ein eingeplanter Beitrag ueberfaellig ist, haengt an der Uhr.
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-10T08:00:00Z') }) })
afterAll(() => { vi.useRealTimers() })

describe('Monat', () => {
  it('folgt der Zeitzone des Vereins und zaehlt ueber den Jahreswechsel', () => {
    expect(monthOf(new Date('2027-02-28T23:30:00Z'), TZ)).toBe('2027-03')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })

  it('beginnt und endet um Mitternacht vor Ort, auch bei der Zeitumstellung', () => {
    expect(monthRange('2027-03', TZ)).toEqual({ from: '2027-02-28T23:00:00.000Z', to: '2027-03-31T22:00:00.000Z' })
  })
})

describe('Eintraege', () => {
  it('nennt bei einem Spiel Uhrzeit, Paarung und Ort', () => {
    expect(fixtureEntry(fixture(), { timeZone: TZ, posts: [] })).toMatchObject({
      kind: 'spiel', day: '2027-03-13', time: '11:00', title: 'U15 gegen SC Lindenthal', detail: 'Heimspiel · Sportpark Nord', state: '', to: `/kalender/spiel/${id(1)}`,
    })
  })

  it('erfindet weder Uhrzeit noch Datum', () => {
    expect(fixtureEntry(fixture({ kickoff_time_confirmed: false }), { timeZone: TZ, posts: [] }).time).toBe('offen')
    expect(fixtureEntry(fixture({ kickoff_at: null }), { timeZone: TZ, posts: [] })).toMatchObject({ day: null, time: '' })
  })

  it('zeigt das Ergebnis aus eigener Sicht und statt des Beitrags', () => {
    const played = { status: 'played' as const, home_score: 1, away_score: 3 }
    expect(fixtureEntry(fixture({ ...played, is_home: false }), { timeZone: TZ, posts: [post()] })).toMatchObject({ state: '3:1', isResult: true, detail: 'Auswärtsspiel · Sportpark Nord' })
    // Ohne Heim oder Auswaerts ist offen, wessen Tore vorn stehen: Eine Niederlage saehe sonst wie ein Sieg aus.
    expect(fixtureEntry(fixture({ ...played, is_home: null }), { timeZone: TZ, posts: [] })).toMatchObject({ state: '', isResult: false, detail: 'Sportpark Nord' })
  })

  it('sagt Absage und Verlegung zuerst', () => {
    expect(fixtureEntry(fixture({ status: 'cancelled' }), { timeZone: TZ, posts: [] }).detail).toBe('Abgesagt · Heimspiel · Sportpark Nord')
    expect(eventEntry(event({ status: 'postponed' }), { timeZone: TZ, posts: [] }).detail).toBe('Verschoben · Vereinsheim')
  })

  it('nennt die Gruppe eines Termins, wenn sie bekannt ist', () => {
    expect(eventEntry(event(), { timeZone: TZ, posts: [], groupName: 'Fußball' }).detail).toBe('Fußball · Vereinsheim')
  })

  it('fuehrt einen mehrtaegigen Termin bis zu seinem letzten Tag', () => {
    // Ganztaegige Termine enden um Mitternacht des Folgetags.
    const camp = eventEntry(event({ all_day: true, starts_at: '2027-03-26T23:00:00Z', ends_at: '2027-03-29T22:00:00Z' }), { timeZone: TZ, posts: [] })
    expect(camp).toMatchObject({ day: '2027-03-27', lastDay: '2027-03-29', time: '', detail: 'Bis Mo., 29. März · Vereinsheim' })
    expect(eventEntry(event({ ends_at: '2027-03-19T21:00:00Z' }), { timeZone: TZ, posts: [] }).lastDay).toBe('2027-03-19')
  })

  it('fasst mehrere Beitraege zu einem Stand zusammen', () => {
    expect(occasionState([])).toBe('')
    expect(occasionState([post({ status: 'draft_ready' }), post()])).toBe('Beitrag geplant')
    expect(occasionState([post({ status: 'published' }), post()])).toBe('Beitrag geplant')
    expect(occasionState([post({ status: 'published' })])).toBe('Beitrag veröffentlicht')
    expect(occasionState([post({ status: 'failed' })])).toBe('Beitrag nicht erschienen')
    expect(occasionState([post({ status: 'cancelled' })])).toBe('')
    expect(occasionState([post({ status: 'awaiting_approval' })])).toBe('Beitrag in Arbeit')
  })

  it('nennt einen eingeplanten Beitrag nicht geplant, wenn das Veroeffentlichen haengt', () => {
    expect(occasionState([post({ publications: ['failed'] })])).toBe('Beitrag nicht erschienen')
    expect(occasionState([post({ publications: ['failed', 'unknown'] })])).toBe('Unklar, ob Beitrag erschienen')
    expect(occasionState([post({ publications: ['cancelled'] })])).toBe('Beitrag nicht mehr eingeplant')
    expect(occasionState([post({ scheduled_for: '2027-03-09T16:00:00Z' })])).toBe('Beitrag überfällig')
    // Wer die Veroeffentlichungen nicht lesen darf, bekommt keine.
    expect(occasionState([post({ publications: [] })])).toBe('Beitrag geplant')
    expect(occasionState([post({ status: 'partially_published', publications: ['published', 'failed'] })])).toBe('Beitrag nicht überall erschienen')
    expect(occasionState([post(), post({ publications: ['failed'] })])).toBe('Beitrag nicht erschienen')
  })
})

describe('Tagesliste', () => {
  const match = fixtureEntry(fixture(), { timeZone: TZ, posts: [post()] })
  const preview = postEntry(post(), { timeZone: TZ, occasion: { day: match.day!, lastDay: match.day! } })
  const news = postEntry(post({ id: id(4), title: 'Neue Trikots', scheduled_for: '2027-03-18T16:00:00Z' }), { timeZone: TZ, occasion: null })
  const old = fixtureEntry(fixture({ id: id(5), kickoff_at: '2027-03-06T14:00:00Z' }), { timeZone: TZ, posts: [] })
  const late = fixtureEntry(fixture({ id: id(6), kickoff_time_confirmed: false }), { timeZone: TZ, posts: [] })
  const entries = [news, late, match, preview, old]
  const keys = (view: ReturnType<typeof calendarDays>) => view.days.map(({ day, entries: list }) => [day, list.map((entry) => entry.id)])

  it('beginnt heute, ordnet nach Uhrzeit und zaehlt, was davor lag', () => {
    const view = calendarDays(entries, { filter: 'alle', day: null, today: '2027-03-10', showPast: false })
    expect(keys(view)).toEqual([['2027-03-13', [id(1), id(6)]], ['2027-03-18', [id(4)]]])
    expect(view.pastCount).toBe(1)
    expect(keys(calendarDays(entries, { filter: 'alle', day: null, today: '2027-03-10', showPast: true }))[0]).toEqual(['2027-03-06', [id(5)]])
  })

  it('zeigt einen vergangenen Monat ganz', () => {
    const view = calendarDays(entries, { filter: 'alle', day: null, today: '2027-05-01', showPast: false, isPastMonth: true })
    expect([view.days.length, view.pastCount]).toEqual([3, 0])
  })

  it('laesst einen laufenden mehrtaegigen Termin stehen', () => {
    const camp = eventEntry(event({ starts_at: '2027-03-08T08:00:00Z', ends_at: '2027-03-12T16:00:00Z' }), { timeZone: TZ, posts: [] })
    expect(keys(calendarDays([camp], { filter: 'alle', day: null, today: '2027-03-10', showPast: false }))).toEqual([['2027-03-08', [id(2)]]])
    expect(calendarDays([camp], { filter: 'alle', day: '2027-03-11', today: '2027-03-10', showPast: false }).days).toHaveLength(1)
  })

  it('nennt den Beitrag zu einem Spiel nicht zweimal, zeigt ihn aber an seinem eigenen Tag', () => {
    const day = (value: string) => calendarDays(entries, { filter: 'alle', day: value, today: '2027-03-10', showPast: false }).days.flatMap((item) => item.entries.map((entry) => entry.kind))
    expect(day('2027-03-12')).toEqual(['beitrag'])
    expect(day('2027-03-13')).toEqual(['spiel', 'spiel'])
    expect(keys(calendarDays(entries, { filter: 'beitraege', day: null, today: '2027-03-10', showPast: false }))).toEqual([['2027-03-12', [id(3)]], ['2027-03-18', [id(4)]]])
  })

  it('zeigt einen kommenden Beitrag, dessen Spiel schon eingeklappt ist', () => {
    const list = (showPast: boolean) => calendarDays([match, preview], { filter: 'alle', day: null, today: '2027-03-12', showPast })
    expect(keys(list(false))).toEqual([['2027-03-13', [id(1)]]])
    const report = postEntry(post({ scheduled_for: '2027-03-15T16:00:00Z' }), { timeZone: TZ, occasion: { day: '2027-03-13', lastDay: '2027-03-13' } })
    const after = calendarDays([match, report], { filter: 'alle', day: null, today: '2027-03-14', showPast: false })
    expect([keys(after), after.pastCount]).toEqual([[['2027-03-15', [id(3)]]], 1])
    // Vorbei sind beide: dann zaehlt nur das Spiel.
    expect(calendarDays([match, preview], { filter: 'alle', day: null, today: '2027-03-14', showPast: false }).pastCount).toBe(1)
  })

  it('zeigt Beitraege am Spieltag, wenn nur Beitraege gewaehlt sind', () => {
    const sameDay = postEntry(post({ scheduled_for: '2027-03-13T16:00:00Z' }), { timeZone: TZ, occasion: { day: '2027-03-13', lastDay: '2027-03-13' } })
    const on = (filter: 'alle' | 'beitraege') => calendarDays([match, sameDay], { filter, day: '2027-03-13', today: '2027-03-10', showPast: false }).days.flatMap((item) => item.entries.map((entry) => entry.kind))
    expect([on('alle'), on('beitraege')]).toEqual([['spiel'], ['beitrag']])
  })

  it('markiert jeden Tag mit einem Eintrag, auch die eines Beitrags und alle Tage eines Lagers', () => {
    const camp = eventEntry(event({ starts_at: '2027-03-30T08:00:00Z', ends_at: '2027-04-02T16:00:00Z' }), { timeZone: TZ, posts: [] })
    expect([...markedDays([...entries, camp], 'alle', '2027-03')].sort()).toEqual(['2027-03-06', '2027-03-12', '2027-03-13', '2027-03-18', '2027-03-30', '2027-03-31'])
    expect([...markedDays(entries, 'termine', '2027-03')]).toEqual([])
  })
})

describe('Adresse', () => {
  it('traegt Monat, Tag und Filter und verwirft Unsinn', () => {
    expect(calendarFromQuery({ monat: '2027-03', tag: '2027-03-13', art: 'spiele' }, '2026-12')).toEqual({ month: '2027-03', day: '2027-03-13', filter: 'spiele' })
    expect(calendarFromQuery({ monat: '2027-13', tag: '2027-03-13', art: 'x' }, '2026-12')).toEqual({ month: '2026-12', day: null, filter: 'alle' })
    expect(calendarFromQuery({ tag: '2026-12-32' }, '2026-12').day).toBeNull()
    expect(calendarToQuery({ month: '2026-12', day: null, filter: 'alle' }, '2026-12')).toEqual({ monat: undefined, tag: undefined, art: undefined })
    expect(calendarToQuery({ month: '2027-03', day: '2027-03-13', filter: 'termine' }, '2026-12')).toEqual({ monat: '2027-03', tag: '2027-03-13', art: 'termine' })
  })
})
