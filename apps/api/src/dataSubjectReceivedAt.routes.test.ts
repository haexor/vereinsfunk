import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import { ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'

const row = {
  id: '20000000-5000-4000-8000-000000000001', organization_id: ORGANIZATION_ID, kind: 'access', subject_kind: 'member',
  directory_person_id: null, subject_label: 'Max Mustermann', received_at: '2026-07-10', due_at: '2026-08-10',
  extended_until: null, extension_reason: null, status: 'open', resolution_note: null, handled_by: null,
  completed_at: null, created_at: '2026-07-10T12:00:00Z',
}
const clients: SupabaseClientFactory = {
  forUser: () => ({}) as unknown as SupabaseClient,
  forService: () => ({
    from: (table: string) => {
      if (table === 'organizations') return chain({ data: { timezone: 'Europe/Berlin' }, error: null })
      if (table === 'data_subject_requests') return { insert: () => ({ select: () => ({ single: async () => ({ data: row, error: null }) }) }) }
      if (table === 'audit_events') return { insert: async () => ({ error: null }) }
      throw new Error(`unexpected table: ${table}`)
    },
  }) as unknown as SupabaseClient,
}

async function enter(receivedAt: string) {
  const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: clients })
  const token = await signAccessToken(USER_ID)
  return app.inject({
    method: 'POST', url: `/v1/organizations/${ORGANIZATION_ID}/data-subject-requests`, headers: { authorization: `Bearer ${token}` },
    payload: { kind: 'access', subjectKind: 'member', subjectLabel: 'Max Mustermann', receivedAt },
  })
}

describe('Eingangsdatum einer Betroffenenanfrage in der Zeitzone des Vereins', () => {
  // 14 Uhr in Deutschland: fuer die Zeitzonen ganz im Osten ist schon morgen.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-07-10T12:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('lehnt den morgigen Tag des Vereins ab', async () => {
    const response = await enter('2026-07-11')
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: 'received_at_in_future' })
  })

  it('nimmt den heutigen Tag des Vereins an', async () => {
    expect((await enter('2026-07-10')).statusCode).toBe(201)
  })
})
