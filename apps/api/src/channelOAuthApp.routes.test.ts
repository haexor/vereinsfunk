import type { SupabaseClient } from '@supabase/supabase-js'
import { FakeTwitterOAuthClient } from '@vereinsfunk/publishing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import { ORGANIZATION_ID, USER_ID, chain, denyingRoleProvider, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'

const PENDING_ID = '10000000-7000-4000-8000-000000000001'

// specs/011: Kanal aus der installierten App verbinden.
describe('connecting a channel from the app', () => {
  const state = {
    id: 'state-1', organization_id: ORGANIZATION_ID, platform: 'twitter', owner_scope: 'organization', owner_department_id: null,
    created_by: USER_ID, expires_at: '', consumed_at: null, code_verifier: 'a'.repeat(43), started_in_app: true,
  }
  let inserts: Record<string, Record<string, unknown>[]>
  let filters: Record<string, unknown>
  let pending: Record<string, unknown> | null

  const clients: SupabaseClientFactory = {
    forUser: () => ({ from: () => { throw new Error('forUser should not be used') } }) as unknown as SupabaseClient,
    forService: () => ({
      from: (table: string) => {
        const insert = async (row: Record<string, unknown>) => { (inserts[table] ??= []).push(row); return { error: null } }
        if (table === 'audit_events') return { insert }
        if (table === 'oauth_states') return { ...chain({ data: state, error: null }), insert, update: () => ({ eq: () => ({ is: () => chain({ data: [{ id: state.id }], error: null }) }) }) }
        const builder: Record<string, unknown> = { ...chain({ data: pending, error: null }), insert }
        const filter = (column: string, value: unknown) => { filters[column] = value; return builder }
        return Object.assign(builder, { select: () => builder, order: () => builder, limit: () => builder, eq: filter, gt: filter })
      },
    }) as unknown as SupabaseClient,
  }

  beforeEach(() => {
    inserts = {}
    filters = {}
    pending = { id: PENDING_ID, organization_id: ORGANIZATION_ID, owner_scope: 'organization', owner_department_id: null }
    state.expires_at = new Date(Date.now() + 60_000).toISOString()
    state.started_in_app = true
    for (const [key, value] of Object.entries({
      PUBLISHING_PROVIDER: 'twitter', TWITTER_OAUTH_REDIRECT_URL: 'https://api.example.test', TWITTER_CLIENT_ID: 'id', TWITTER_CLIENT_SECRET: 'secret',
      API_PUBLIC_BASE_URL: 'https://api.example.test', WEB_BASE_URL: 'https://verein.example.test',
    })) vi.stubEnv(key, value)
  })
  afterEach(() => vi.unstubAllEnvs())

  async function callback(query: string, accounts = [{ externalAccountId: 'x-1', displayName: 'sv', accessToken: 'token' }]) {
    const app = await startApp({ supabaseClients: clients, twitterOAuthClient: new FakeTwitterOAuthClient(accounts) })
    return new URL(String((await app.inject({ method: 'GET', url: `/v1/channels/connect/twitter/callback?${query}` })).headers.location))
  }

  async function claim(payload: unknown, roleProvider = organizationManagerRoleProvider, times = 1) {
    const app = await startApp({ supabaseClients: clients, roleProvider })
    const headers = { authorization: `Bearer ${await signAccessToken(USER_ID)}` }
    let response = await app.inject({ method: 'POST', url: '/v1/oauth-pending/claim', headers, payload: payload as object })
    for (let index = 1; index < times; index++) response = await app.inject({ method: 'POST', url: '/v1/oauth-pending/claim', headers, payload: payload as object })
    return response
  }

  it.each([['&client=app', true], ['', false]])('remembers where the connection started (%s)', async (client, started) => {
    const app = await startApp({ supabaseClients: clients, roleProvider: organizationManagerRoleProvider, twitterOAuthClient: new FakeTwitterOAuthClient([]) })
    const response = await app.inject({
      method: 'GET', url: `/v1/channels/connect/twitter/start?organizationId=${ORGANIZATION_ID}&ownerScope=organization${client}`,
      headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
    })
    expect(response.statusCode).toBe(200)
    expect(inserts.oauth_states).toEqual([expect.objectContaining({ started_in_app: started })])
  })

  it('shows the browser a code, never the id of the connection', async () => {
    const target = await callback('code=abc&state=nonce')
    expect(target.origin + target.pathname).toBe('https://verein.example.test/zurueck-zur-app')
    expect([...target.searchParams.keys()]).toEqual(['code'])
    expect(target.searchParams.get('code')).toMatch(/^\d{6}$/)
    expect(inserts.oauth_pending_connections).toEqual([expect.objectContaining({ return_code: target.searchParams.get('code'), created_by: USER_ID })])
  })

  it.each([['error=access_denied&state=nonce', 'denied'], ['code=abc&state=nonce', 'no_accounts']])('leads back to the app page after a failure (%s)', async (query, error) => {
    const target = await callback(query, [])
    expect(`${target.pathname}${target.search}`).toBe(`/zurueck-zur-app?oauthError=${error}`)
  })

  it('leads to the channels when it started in the browser', async () => {
    state.started_in_app = false
    expect(`${(await callback('error=access_denied&state=nonce')).pathname}`).toBe('/kanaele')
    const target = await callback('code=abc&state=nonce')
    expect([target.pathname, ...target.searchParams.keys()]).toEqual(['/kanaele', 'pending'])
    expect(inserts.oauth_pending_connections).toEqual([expect.objectContaining({ return_code: null })])
  })

  it('hands over only the own, unexpired connection with this code', async () => {
    const response = await claim({ organizationId: ORGANIZATION_ID, code: '123456' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ id: PENDING_ID })
    expect(filters).toMatchObject({ organization_id: ORGANIZATION_ID, created_by: USER_ID, return_code: '123456' })
    expect(Date.parse(String(filters.expires_at))).toBeGreaterThan(Date.now() - 5000)
  })

  it('answers a wrong code, a missing permission and a malformed code', async () => {
    expect((await claim({ organizationId: ORGANIZATION_ID, code: '123456' }, denyingRoleProvider)).statusCode).toBe(403)
    expect((await claim({ organizationId: ORGANIZATION_ID, code: '12' })).statusCode).toBe(400)
    pending = null
    expect((await claim({ organizationId: ORGANIZATION_ID, code: '123456' })).statusCode).toBe(404)
  })

  it('stops guessing', async () => {
    pending = null
    expect((await claim({ organizationId: ORGANIZATION_ID, code: '123456' }, organizationManagerRoleProvider, 11)).statusCode).toBe(429)
  })
})
