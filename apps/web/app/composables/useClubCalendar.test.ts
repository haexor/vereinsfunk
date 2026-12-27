import { computed, nextTick, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveScopeContext } from './useActiveScope'
import { useClubCalendar } from './useClubCalendar'
import { useScopedLoad } from './useLatestRequest'

const id = (n: number) => `10000000-1000-4000-8000-${String(n).padStart(12, '0')}`
const GAME = { id: id(1), department_id: id(90), team_id: id(91), opponent_name: 'TuS', own_team_label: 'U13', kickoff_at: '2027-03-13T14:00:00+00:00', kickoff_time_confirmed: true, venue_name: null, is_home: true, status: 'scheduled', home_score: null, away_score: null }
const EVENT = { id: id(2), department_id: id(90), team_id: null, title: 'Elternabend', starts_at: '2027-03-10T18:00:00+00:00', ends_at: null, all_day: false, location_name: null, status: 'scheduled' }
const POST = { id: id(3), status: 'scheduled', scheduled_for: '2027-03-12T16:00:00+00:00', version: { title: 'Vorschau', publications: [{ status: 'queued' }] } }

describe('useClubCalendar', () => {
  let tables: Record<string, unknown[]>
  let calls: string[]
  let failing: string
  let links: { occasionId: string; postId: string }[]

  beforeEach(() => {
    calls = []
    failing = ''
    tables = { fixtures: [GAME], club_events: [EVENT], posts: [] }
    links = []
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-01T08:00:00Z') })
    vi.stubGlobal('useApiClient', () => ({ request: async (path: string) => { calls.push(`api: ${path}`); return { items: links } } }))
    for (const [name, value] of Object.entries({ ref, computed, watch, useScopedLoad })) vi.stubGlobal(name, value)
    vi.stubGlobal('useSupabaseClient', () => ({
      from: (table: string) => {
        const filters: string[] = []
        let range: [number, number] | null = null
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'eq', 'is', 'in', 'gte', 'lt', 'not', 'or', 'order']) {
          query[method] = (...args: unknown[]) => { if (method !== 'select') filters.push([method, ...args].join(' ')); return query }
        }
        query.range = (from: number, to: number) => { range = [from, to]; return query }
        query.throwOnError = async () => {
          calls.push(`${table}: ${filters.join('; ')}`)
          if (failing === table) throw new Error('offline')
          const rows = (tables[table] ?? []).filter((row) => filters.includes('is kickoff_at ') === ((row as typeof GAME).kickoff_at === null) || table !== 'fixtures')
          return { data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null }
        }
        return query
      },
    }))
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  const load = async ({ departmentId = null as string | null, teamId = null as string | null, social = true } = {}) => {
    const month = ref('2027-03')
    const context = {
      organizationId: computed(() => 'verein'), departmentId: computed(() => departmentId), teamId: computed(() => teamId), organizationTimezone: computed(() => 'Europe/Berlin'),
      organization: computed(() => ({ departments: [{ id: id(90), name: 'Fußball', teams: [{ id: id(91), name: 'U13' }] }] })),
    } as unknown as ActiveScopeContext
    const calendar = useClubCalendar(context, month, computed(() => social))
    await calendar.ready
    return { ...calendar, month }
  }
  const callTo = (table: string) => calls.filter((call) => call.startsWith(`${table}:`)).join('\n')

  it('asks for the month in the time zone of the club', async () => {
    const { entries } = await load()
    expect(callTo('fixtures')).toContain('gte kickoff_at 2027-02-28T23:00:00.000Z; lt kickoff_at 2027-03-31T22:00:00.000Z')
    expect(callTo('club_events')).toContain('or starts_at.gte.2027-02-28T23:00:00.000Z,ends_at.gt.2027-02-28T23:00:00.000Z')
    expect(entries.value.map((entry) => entry.title).sort()).toEqual(['Elternabend', 'U13 gegen TuS'])
  })

  it('limits matches and posts to the group and keeps dates of the levels above', async () => {
    await load({ departmentId: id(90), teamId: id(91) })
    expect(callTo('fixtures')).toContain(`eq team_id ${id(91)}`)
    expect(callTo('posts')).toContain(`eq team_id ${id(91)}`)
    expect(callTo('club_events')).toContain(`or department_id.eq.${id(90)},department_id.is.null; or team_id.eq.${id(91)},team_id.is.null`)
  })

  it('shows a post at its match and marks it as already shown', async () => {
    tables.posts = [POST]
    links = [{ occasionId: id(1), postId: id(3) }]
    const { entries } = await load()
    expect(entries.value.find((entry) => entry.kind === 'spiel')?.state).toBe('Beitrag geplant')
    expect(entries.value.find((entry) => entry.kind === 'beitrag')).toMatchObject({ title: 'Vorschau', day: '2027-03-12', occasion: { day: '2027-03-13', lastDay: '2027-03-13' } })
  })

  it('keeps a post on its own when its match shows the result instead', async () => {
    tables.fixtures = [{ ...GAME, status: 'played', home_score: 3, away_score: 1 }]
    tables.posts = [POST]
    links = [{ occasionId: id(1), postId: id(3) }]
    const { entries } = await load()
    expect(entries.value.find((entry) => entry.kind === 'beitrag')?.occasion).toBeNull()
  })

  it('asks for no posts without Social Media', async () => {
    await load({ social: false })
    expect(calls.map((call) => call.split(':')[0])).toEqual(['fixtures', 'fixtures', 'club_events'])
  })

  it('loads more than one page of a busy month', async () => {
    tables.fixtures = Array.from({ length: 1001 }, (_, index) => ({ ...GAME, id: id(1000 + index) }))
    expect((await load({ social: false })).entries.value.filter((entry) => entry.kind === 'spiel')).toHaveLength(1001)
  })

  it('keeps matches without a date apart', async () => {
    tables.fixtures = [GAME, { ...GAME, id: id(7), kickoff_at: null }]
    const { entries, undated } = await load()
    expect([entries.value.filter((entry) => entry.kind === 'spiel').map((entry) => entry.id), undated.value.map((entry) => entry.id)]).toEqual([[id(1)], [id(7)]])
  })

  it('keeps a cancelled match without a date reachable', async () => {
    await load({ social: false })
    expect(callTo('fixtures')).toContain('in status scheduled,postponed,unknown,cancelled')
  })

  it('reports a failure instead of an empty month and drops the entries of the month before', async () => {
    const calendar = await load()
    failing = 'club_events'
    calendar.month.value = '2027-04'
    await nextTick()
    await vi.waitFor(() => expect(calendar.failed.value).toBe(true))
    expect([calendar.entries.value, calendar.loading.value]).toEqual([[], false])
  })
})
