import { computed, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useClubOccasion } from './useClubOccasion'
import { useScopedLoad } from './useLatestRequest'

const id = (n: number) => `10000000-1000-4000-8000-${String(n).padStart(12, '0')}`
const GAME = { id: id(1), department_id: id(90), team_id: id(91), opponent_name: 'TuS', own_team_label: 'U13', kickoff_at: '2027-03-13T14:00:00+00:00', kickoff_time_confirmed: true, venue_name: null, is_home: true, status: 'scheduled', home_score: null, away_score: null, competition: null, venue_address: null, note: 'Treffpunkt 13 Uhr', source_id: null }
const EVENT = { id: id(2), department_id: null, team_id: null, title: 'Elternabend', starts_at: '2027-03-10T18:00:00+00:00', ends_at: null, all_day: false, location_name: null, status: 'scheduled', description: null, location_address: null, registration_url: null, source_id: null }
const post = (n: number, status: string) => ({ id: id(n), status, scheduled_for: null, version: { title: `Beitrag ${n}`, publications: [] } })

describe('useClubOccasion', () => {
  let tables: Record<string, unknown[]>
  let calls: string[]
  let failing: string
  let links: { occasionId: string; postId: string }[]

  beforeEach(() => {
    calls = []
    failing = ''
    tables = { fixtures: [GAME], club_events: [EVENT], playerboard_veo_matches: [{ fixture_id: id(1) }], posts: [] }
    links = []
    vi.stubGlobal('useApiClient', () => ({ request: async () => { calls.push('api'); return { items: links } } }))
    for (const [name, value] of Object.entries({ ref, computed, watch, useScopedLoad })) vi.stubGlobal(name, value)
    vi.stubGlobal('useSupabaseClient', () => ({
      from: (table: string) => {
        const filters: string[] = []
        const run = (single: boolean, throws: boolean) => {
          calls.push(`${table}: ${filters.join('; ')}`)
          if (failing === table) {
            if (throws) throw new Error('offline')
            return { data: null, error: { message: 'offline' } }
          }
          const rows = tables[table] ?? []
          return { data: single ? rows[0] ?? null : rows, error: null }
        }
        let single = false
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'eq', 'in', 'not']) query[method] = (...args: unknown[]) => { if (method !== 'select') filters.push([method, ...args].join(' ')); return query }
        query.maybeSingle = () => { single = true; return query }
        query.throwOnError = async () => run(single, true)
        query.limit = async () => run(false, false)
        return query
      },
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const load = async (kind: 'spiel' | 'termin', social = true) => {
    const loaded = useClubOccasion(kind, kind === 'spiel' ? id(1) : id(2), computed(() => 'verein'), computed(() => social))
    await loaded.ready
    return loaded
  }

  it('reads a match of the chosen club with its posts', async () => {
    tables.posts = [post(3, 'published'), post(5, 'draft')]
    links = [{ occasionId: id(1), postId: id(3) }, { occasionId: id(1), postId: id(5) }]
    const { occasion, posts, loading } = await load('spiel')
    expect(calls).toContain(`fixtures: eq organization_id verein; eq id ${id(1)}`)
    expect(occasion.value).toMatchObject({ kind: 'spiel', hasAnalysis: true, row: { note: 'Treffpunkt 13 Uhr' } })
    expect(posts.value.map((entry) => entry.id)).toEqual([id(3), id(5)])
    expect(loading.value).toBe(false)
  })

  it('does not ask for posts without Social Media', async () => {
    const { occasion } = await load('termin', false)
    expect(occasion.value?.kind).toBe('termin')
    expect(calls).toHaveLength(1)
  })

  it('tells a missing entry from a failed one', async () => {
    tables.fixtures = []
    const missing = await load('spiel')
    expect([missing.occasion.value, missing.failed.value]).toEqual([null, false])
    failing = 'fixtures'
    const failed = await load('spiel')
    expect([failed.occasion.value, failed.failed.value]).toEqual([null, true])
  })

  it('keeps the match when only the analysis cannot be read', async () => {
    failing = 'playerboard_veo_matches'
    const { occasion, failed } = await load('spiel')
    expect(occasion.value?.hasAnalysis).toBe(false)
    expect(failed.value).toBe(false)
  })
})
