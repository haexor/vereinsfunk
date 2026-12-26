import { computed, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveScopeContext } from './useActiveScope'
import { useScopedLoad } from './useLatestRequest'
import { useStartSchedule } from './useStartSchedule'

const ID = '10000000-1000-4000-8000-000000000001'
const PLAYED = { id: ID, department_id: ID, team_id: ID, opponent_name: 'TuS', own_team_label: 'U13', kickoff_at: '2026-03-14T14:00:00Z', is_home: true, home_score: 3, away_score: 1 }

describe('useStartSchedule', () => {
  let failing = ''
  let calls: string[] = []
  let recordings: unknown[] = []

  beforeEach(() => {
    failing = ''
    calls = []
    recordings = []
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useSupabaseClient', () => ({
      from: (table: string) => {
        let rows: unknown[] = table === 'playerboard_veo_matches' ? recordings : []
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'in', 'gte', 'lte', 'order']) query[method] = () => query
        query.eq = (column: string, value: string) => {
          calls.push(`${table}.${column}=${value}`)
          if (value === 'played') rows = [PLAYED, { ...PLAYED, id: '10000000-1000-4000-8000-000000000002' }]
          return query
        }
        query.not = (column: string, operator: string, value: unknown) => { calls.push(`${table}:${column} not ${operator} ${value}`); return query }
        query.or = (filter: string) => { calls.push(`${table}:${filter}`); return query }
        query.limit = async () => { calls.push(`sent:${table}`); return (failing === table ? { data: null, error: new Error('offline') } : { data: rows, error: null }) }
        return query
      },
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const load = async (scope: { departmentId: string | null; teamId: string | null }) => {
    const context = {
      organizationId: computed(() => 'verein'), departmentId: computed(() => scope.departmentId), teamId: computed(() => scope.teamId),
      organizationTimezone: computed(() => 'Europe/Berlin'),
    } as unknown as ActiveScopeContext
    const result = useStartSchedule(context)
    await result.ready
    return result
  }

  it('limits matches to the team and keeps dates of the whole club', async () => {
    const { lastMatch } = await load({ departmentId: 'fussball', teamId: 'u13' })
    expect(calls).toEqual(expect.arrayContaining(['fixtures.team_id=u13', 'club_events:team_id.eq.u13,team_id.is.null', 'club_events:department_id.eq.fussball,department_id.is.null']))
    expect(lastMatch.value?.home_score).toBe(3)
  })

  it('knows a few recent matches, the latest first', async () => {
    const { lastMatch, recentMatches } = await load({ departmentId: null, teamId: null })
    expect(recentMatches.value).toHaveLength(2)
    expect(lastMatch.value?.id).toBe(ID)
  })

  it('shows the last match only when it is known which score is the own one', async () => {
    await load({ departmentId: null, teamId: null })
    expect(calls).toContain('fixtures:is_home not is null')
  })

  it('keeps all-day events and matches without a kickoff time for the whole day', async () => {
    vi.useFakeTimers({ now: new Date('2026-08-09T07:00:00Z'), toFake: ['Date'] })
    await load({ departmentId: null, teamId: null })
    vi.useRealTimers()
    expect(calls).toContain('club_events:starts_at.gte.2026-08-09T07:00:00.000Z,and(all_day.eq.true,starts_at.gte.2026-08-08T22:00:00.000Z)')
    expect(calls).toContain('fixtures:kickoff_at.gte.2026-08-09T07:00:00.000Z,and(kickoff_time_confirmed.eq.false,kickoff_at.eq.2026-08-08T22:00:00.000Z)')
  })

  it('knows whether the match of any selected level has an analysis', async () => {
    expect((await load({ departmentId: ID, teamId: ID })).hasAnalysis.value).toBe(false)
    recordings = [{ fixture_id: ID }]
    expect((await load({ departmentId: ID, teamId: ID })).hasAnalysis.value).toBe(true)
    expect((await load({ departmentId: null, teamId: null })).hasAnalysis.value).toBe(true)
    expect(calls).toContain(`playerboard_veo_matches.team_id=${ID}`)
  })

  it('reports a failure instead of an empty calendar', async () => {
    failing = 'club_events'
    const { failed, dates, loading } = await load({ departmentId: null, teamId: null })
    expect([failed.value, loading.value, dates.value]).toEqual([true, false, []])
  })

  it('keeps the schedule when only the analysis cannot be looked up', async () => {
    failing = 'playerboard_veo_matches'
    const { failed, lastMatch, hasAnalysis } = await load({ departmentId: ID, teamId: ID })
    expect([failed.value, lastMatch.value?.id, hasAnalysis.value]).toEqual([false, ID, false])
  })
})
