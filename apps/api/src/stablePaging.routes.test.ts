import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, grantingRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'

const POST_ID = '16000000-1000-4000-8000-000000000001'
const at = '2026-07-10T10:00:00Z'
const rowsByTable: Record<string, Record<string, unknown>[]> = {
  posts: [{ id: POST_ID, created_at: at, department_id: DEPARTMENT_ID }],
  approval_requests: [{ id: '16000000-2000-4000-8000-000000000001' }],
  post_versions: [{ id: '16000000-3000-4000-8000-000000000001', post_id: POST_ID, version_number: 1 }],
}

// Zeichnet auf, welche Abfragen blaettern, ohne vorher zu sortieren -- Postgres garantiert ihnen
// zwischen zwei Seiten keine gleiche Reihenfolge.
async function pagedQueries(urls: readonly string[]) {
  const paged = new Set<string>()
  const unordered = new Set<string>()
  const query = (table: string) => {
    let ordered = false
    const builder = chain({ data: rowsByTable[table] ?? [], error: null })
    return Object.assign(builder, {
      order: () => { ordered = true; return builder },
      range: () => { paged.add(table); if (!ordered) unordered.add(table); return builder },
      maybeSingle: async () => ({ data: { departments: { organization_id: ORGANIZATION_ID }, organizations: { timezone: 'Europe/Berlin' } }[table] ?? null, error: null }),
    })
  }
  const client = { from: query, rpc: query } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: grantingRoleProvider, supabaseClients: { forUser: () => client, forService: () => client } })
  const headers = { authorization: `Bearer ${await signAccessToken(USER_ID)}` }
  for (const url of urls) expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(200)
  return { paged: [...paged].sort(), unordered: [...unordered] }
}

describe('seitenweise gelesene Listen sind sortiert', () => {
  it('orders every paged query of the analytics routes', async () => {
    const range = `organizationId=${ORGANIZATION_ID}&from=2026-07-01&to=2026-07-31`
    const result = await pagedQueries([`/v1/analytics/summary?${range}`, `/v1/analytics/breakdown?${range}&dimension=preset`])
    expect(result.paged).toEqual([
      'approval_decisions', 'approval_requests', 'channel_quotas', 'count_publications_for_quotas', 'post_status_events', 'post_versions', 'posts', 'publications', 'submissions', 'workflow_runs',
    ])
    expect(result.unordered).toEqual([])
  })

  it('orders every paged query of the content suggestions', async () => {
    const result = await pagedQueries([`/v1/departments/${DEPARTMENT_ID}/content-suggestions`])
    expect(result.paged).toEqual(['composition_sessions', 'submissions'])
    expect(result.unordered).toEqual([])
  })
})
