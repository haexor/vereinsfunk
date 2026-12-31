import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import { INVITATION_ID, ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, serviceClientCapturingAudit, signAccessToken, startApp } from './testSupport.js'

const leftError = { data: null, error: { code: 'P0001', message: 'directory_person_left' } }
const openInvitation = { organization_id: ORGANIZATION_ID, department_id: null, team_id: null, email: 'lea@example.com', role: 'organization_viewer', send_count: 1, accepted_at: null, revoked_at: null }

/** Die Datenbank lehnt jeden Weg zum Zugang einer ausgetretenen Person mit demselben Fehler ab. */
const clients: SupabaseClientFactory = {
  forUser: () =>
    ({
      rpc: async (fn: string) => (fn === 'email_has_membership' ? { data: false, error: null } : leftError),
      from: () => ({ select: () => chain({ data: openInvitation, error: null }) }),
    }) as unknown as SupabaseClient,
  forService: () => serviceClientCapturingAudit([]),
}

async function post(url: string, payload?: Record<string, unknown>) {
  const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: clients })
  return app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, ...(payload ? { payload } : {}) })
}

describe('invitations for people who left', () => {
  it('refuses a new invitation', async () => {
    const response = await post('/v1/invitations', { organizationId: ORGANIZATION_ID, email: 'lea@example.com', role: 'organization_viewer' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'person_left' })
  })

  it('refuses to send an open invitation again', async () => {
    const response = await post(`/v1/invitations/${INVITATION_ID}/resend`)
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'person_left' })
  })

  it('treats an open invitation as no longer valid on acceptance', async () => {
    const response = await post('/v1/invitations/accept', { token: 'some-raw-token' })
    expect(response.statusCode).toBe(410)
    expect(response.json()).toMatchObject({ error: 'invitation_not_found_or_expired' })
  })
})
