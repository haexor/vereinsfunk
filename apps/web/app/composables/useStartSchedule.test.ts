import { computed, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveScopeContext } from './useActiveScope'
import { useScopedLoad } from './useLatestRequest'
import { useStartSchedule } from './useStartSchedule'

const ID = '10000000-1000-4000-8000-000000000001'
const PLAYED = { id: ID, team_id: ID, opponent_name: 'TuS', own_team_label: 'U13', kickoff_at: '2026-03-14T14:00:00Z', is_home: true, home_score: 3, away_score: 1 }

describe('useStartSchedule', () => {
  let failing = false
  let calls: string[] = []

  beforeEach(() => {
    failing = false
    calls = []
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useSupabaseClient', () => ({
      from: (table: string) => {
        let rows: unknown[] = []
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'in', 'gte', 'lte', 'order']) query[method] = () => query
        query.eq = (column: string, value: string) => {
          calls.push(`${table}.${column}=${value}`)
          if (value === 'played') rows = [PLAYED]
          return query
        }
        query.or = (filter: string) => { calls.push(`${table}:${filter}`); return query }
        query.limit = async () => { calls.push(`sent:${table}`); return (failing && table === 'club_events' ? { data: null, error: new Error('offline') } : { data: rows, error: null }) }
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

  it('reports a failure instead of an empty calendar', async () => {
    failing = true
    const { failed, dates, loading } = await load({ departmentId: null, teamId: null })
    expect([failed.value, loading.value, dates.value]).toEqual([true, false, []])
  })
})
