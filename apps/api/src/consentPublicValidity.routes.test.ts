import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEPARTMENT_ID, ORGANIZATION_ID, chain, denyingRoleProvider, startApp } from './testSupport.js'

const scope = { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null }

describe('POST /v1/consent-requests/by-token/:token/respond', () => {
  it('keeps the term of the asking department when the person has left all departments since', async () => {
    let record: Record<string, unknown> = {}
    const requestRow = {
      id: '15000000-5000-4000-8000-000000000001', organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, directory_person_id: '15000000-3000-4000-8000-000000000001',
      recipient_role: 'guardian', requested_scope: scope, text_version: 'default-template', status: 'sent', expires_at: '2999-01-01T00:00:00Z', created_by: null,
    }
    const tables: Record<string, unknown> = {
      consent_requests: { select: () => chain({ data: requestRow, error: null }), update: () => chain({ data: { id: requestRow.id }, error: null }) },
      directory_people: chain({ data: { is_minor: true }, error: null }),
      directory_person_assignments: chain({ data: [], error: null }),
      policy_settings: chain({ data: [{ scope: 'department', department_id: DEPARTMENT_ID, consent_validity_months: 12 }], error: null }),
      consent_records: { insert: (row: Record<string, unknown>) => { record = row; return chain({ data: row, error: null }) } },
      audit_events: { insert: async () => ({ error: null }) },
    }
    const service = { from: (table: string) => tables[table] } as unknown as SupabaseClient
    const app = await startApp({ roleProvider: denyingRoleProvider, supabaseClients: { forUser: () => service, forService: () => service } })

    const response = await app.inject({ method: 'POST', url: '/v1/consent-requests/by-token/token/respond', payload: { decision: 'granted' } })

    expect(response.statusCode).toBe(200)
    expect(record.valid_until).toEqual(expect.any(String))
  })
})
