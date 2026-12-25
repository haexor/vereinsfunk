import { describe, expect, it } from 'vitest'
import { ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>

// Bildet max_rows=1000 nach: jede Antwort ist gekappt, und nur sortierte Abfragen blaettern stabil.
function cappedRpc(rows: readonly Row[]) {
  let window = { from: 0, to: 999 }
  let ordered = false
  const builder: Row = {
    order: () => { ordered = true; return builder },
    range: (from: number, to: number) => { expect(ordered).toBe(true); window = { from, to: Math.min(to, from + 999) }; return builder },
    then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => resolve({ data: rows.slice(window.from, window.to + 1), error: null }),
  }
  return builder
}

async function runRetention(dryRun: boolean, rpcRows: Record<string, readonly Row[]>) {
  const removed: string[] = []
  const written: Record<string, string[]> = {}
  const recordIds = (table: string) => ({ in: async (_column: string, ids: string[]) => { written[table] = [...(written[table] ?? []), ...ids]; return { error: null } } })
  const service = {
    from: (table: string) => {
      if (table === 'retention_settings') {
        return chain({
          data: {
            organization_id: ORGANIZATION_ID, raw_media_days: 90, derivative_days: 30, audit_event_days: 1095, consent_evidence_years: 5, status_event_days: 730,
            updated_at: '2026-08-08T00:00:00Z',
          },
          error: null,
        })
      }
      return { ...chain({ data: [], error: null }), insert: async () => ({ error: null }), update: () => recordIds(table), delete: () => recordIds(table) }
    },
    rpc: (fn: string) => cappedRpc(rpcRows[fn] ?? []),
    storage: { from: () => ({ remove: async (paths: string[]) => { removed.push(...paths); return { error: null } }, list: async () => ({ data: [], error: null }) }) },
  } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => ({}) as unknown as SupabaseClient, forService: () => service } })
  const response = await app.inject({
    method: 'POST', url: `/v1/organizations/${ORGANIZATION_ID}/retention/run`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, payload: { dryRun },
  })
  expect(response.statusCode).toBe(200)
  const results = (response.json() as { results: { ruleKey: string; entityCount: number }[] }).results
  return { removed, written, countOf: (ruleKey: string) => results.find((result) => result.ruleKey === ruleKey)?.entityCount }
}

describe('POST /v1/organizations/:id/retention/run -- vollstaendige Kandidatenlisten', () => {
  const rows = (idColumn: string) => Array.from({ length: 1001 }, (_, index) => ({ [idColumn]: `id-${index}`, bucket_id: 'raw-media', object_path: `organizations/x/${idColumn}/${index}` }))
  const rpcRows = {
    select_expired_raw_media: rows('media_asset_id'),
    select_expired_media_derivatives: rows('media_derivative_id'),
    select_expired_consent_evidence: rows('consent_record_id'),
  }

  it.each([true, false])('handles more rows than PostgREST returns at once (dryRun %s)', async (dryRun) => {
    const run = await runRetention(dryRun, rpcRows)
    expect([run.countOf('raw_media'), run.countOf('media_derivatives'), run.countOf('consent_evidence')]).toEqual([1001, 1001, 1001])
    expect(run.removed).toHaveLength(dryRun ? 0 : 3003)
    expect(run.written.consent_records?.length ?? 0).toBe(dryRun ? 0 : 1001)
  })

  it('removes a file shared by several consent records once and clears the path on all of them', async () => {
    const shared = { bucket_id: 'raw-media', object_path: 'organizations/x/consents/1/nachweis' }
    const run = await runRetention(false, { select_expired_consent_evidence: [{ consent_record_id: 'original', ...shared }, { consent_record_id: 'successor', ...shared }] })
    expect(run.removed).toEqual([shared.object_path])
    expect(run.written.consent_records).toEqual(['original', 'successor'])
  })
})
