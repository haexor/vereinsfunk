import type { SupabaseClient } from '@supabase/supabase-js'
import { byteaToBuffer, ciphertextToBytea, createSecretBox } from '@vereinsfunk/secrets'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, denyingRoleProvider, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'

// Laeuft der Zugang eines Kanals ab, verbindet die Person dasselbe Konto erneut: der bestehende
// Kanal behaelt Freigaben, Kontingente und Veroeffentlichungen und bekommt nur ein neues Geheimnis.

const PENDING_ID = '10000000-7000-4000-8000-000000000001'
const CONNECTION_ID = '10000000-8000-4000-8000-000000000099'
const secretBox = createSecretBox({ v1: Buffer.alloc(32, 7).toString('base64') }, 'v1')

function setup(existing: Record<string, unknown> | null) {
  const sealed = secretBox.seal('new-page-token', `${PENDING_ID}:page-1`)
  const pending = {
    id: PENDING_ID, organization_id: ORGANIZATION_ID, platform: 'facebook', owner_scope: 'organization', owner_department_id: null,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    available_accounts: [{ externalAccountId: 'page-1', displayName: 'SV Seite', pageAccessTokenCiphertext: ciphertextToBytea(sealed.ciphertext).slice(2), pageAccessTokenKeyVersion: sealed.keyVersion }],
  }
  const calls = { secrets: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[], filters: [] as unknown[][], audit: [] as Record<string, unknown>[], pendingDeleted: 0 }
  const service = {
    from: (table: string) => {
      if (table === 'oauth_pending_connections') {
        return { ...chain({ data: pending, error: null }), delete: () => { calls.pendingDeleted += 1; return chain({ data: null, error: null }) } }
      }
      if (table === 'social_connections') {
        const lookup = chain({ data: existing, error: null })
        lookup.eq = (...filter: unknown[]) => { calls.filters.push(filter); return lookup }
        lookup.is = (...filter: unknown[]) => { calls.filters.push(filter); return lookup }
        return {
          insert: () => chain({ data: null, error: { code: '23505', message: 'duplicate key value' } }),
          select: () => lookup,
          update: (values: Record<string, unknown>) => { calls.updates.push(values); return chain({ data: { ...existing, ...values }, error: null }) },
        }
      }
      if (table === 'social_connection_secrets') return { upsert: async (row: Record<string, unknown>) => { calls.secrets.push(row); return { error: null } } }
      if (table === 'channel_scopes') return chain({ data: [], error: null })
      if (table === 'audit_events') return { insert: async (row: Record<string, unknown>) => { calls.audit.push(row); return { error: null } } }
      throw new Error(`unexpected service table in test fake: ${table}`)
    },
  } as unknown as SupabaseClient
  const clients: SupabaseClientFactory = { forUser: () => ({}) as unknown as SupabaseClient, forService: () => service }
  return { clients, calls }
}

const existingRow = {
  id: CONNECTION_ID, organization_id: ORGANIZATION_ID, platform: 'facebook', external_account_id: 'page-1', display_name: 'SV Seite', status: 'action_required',
  owner_scope: 'organization', owner_department_id: null, responsible_profile_id: null, purpose: null, last_verified_at: null, token_expires_at: null,
  archived_at: null, confidential: false, imprint_url: null, privacy_url: null, editorial_responsible_profile_id: null, editorial_responsible_note: null,
  website_url: null, max_characters: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
}

async function select(clients: SupabaseClientFactory, roleProvider = organizationManagerRoleProvider) {
  const app = await startApp({ roleProvider, supabaseClients: clients })
  return app.inject({
    method: 'POST', url: `/v1/oauth-pending/${PENDING_ID}/select`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, payload: { externalAccountId: 'page-1' },
  })
}

describe('reconnecting an already connected account', () => {
  it('stores the new token on the existing channel and activates it again', async () => {
    const { clients, calls } = setup(existingRow)
    const response = await select(clients)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ id: CONNECTION_ID, status: 'active' })
    expect(calls.filters).toEqual(expect.arrayContaining([['organization_id', ORGANIZATION_ID], ['platform', 'facebook'], ['external_account_id', 'page-1'], ['archived_at', null]]))
    expect(calls.secrets).toHaveLength(1)
    expect(calls.secrets[0]).toMatchObject({ organization_id: ORGANIZATION_ID, social_connection_id: CONNECTION_ID })
    expect(secretBox.open(byteaToBuffer(calls.secrets[0]!.token_ciphertext as string), 'v1', CONNECTION_ID)).toBe('new-page-token')
    expect(calls.updates).toEqual([{ status: 'active' }])
    expect(calls.audit).toEqual([expect.objectContaining({ action: 'channel.reconnected', entity_id: CONNECTION_ID, actor_user_id: USER_ID })])
    expect(JSON.stringify(calls.audit)).not.toContain('new-page-token')
    expect(calls.pendingDeleted).toBe(1)
  })

  it.each([
    ['another owner scope', { ...existingRow, owner_scope: 'department', owner_department_id: DEPARTMENT_ID }],
    ['a row that is no longer active', null],
  ])('keeps rejecting %s', async (_name, existing) => {
    const { clients, calls } = setup(existing)
    const response = await select(clients)
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'already_connected' })
    expect(calls).toMatchObject({ secrets: [], updates: [], audit: [], pendingDeleted: 0 })
  })

  it('needs the permission to manage channels in the owner scope', async () => {
    const { clients, calls } = setup(existingRow)
    const response = await select(clients, denyingRoleProvider)
    expect(response.statusCode).toBe(403)
    expect(calls).toMatchObject({ secrets: [], updates: [], audit: [], pendingDeleted: 0 })
  })
})
