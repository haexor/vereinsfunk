import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { ORGANIZATION_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

// specs/011: Kontoloeschung. Was die Datenbank dabei entfernt, prueft supabase/tests/account_deletion.test.sql.

const BLOCKER = { reason: 'last_owner', organizationId: ORGANIZATION_ID, organizationName: 'SV Nordstadt', departmentId: null, departmentName: null }
const OTHER_ID = '10000000-0000-4000-8000-0000000000ff'

function setup(options: { blockers?: unknown[]; rpcError?: string; authErrors?: ('returned' | 'thrown')[] } = {}) {
  const calls: { name: string; args: unknown }[] = []
  const authErrors = [...(options.authErrors ?? [])]
  const service = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args })
      if (name === 'account_deletion_blockers') return { data: options.blockers ?? [], error: null }
      if (options.rpcError) return { data: null, error: new Error(options.rpcError) }
      return { data: null, error: options.blockers?.length ? new Error('account_deletion_blocked') : null }
    },
    auth: {
      admin: {
        deleteUser: async (...args: unknown[]) => {
          calls.push({ name: 'deleteUser', args })
          const failure = authErrors.shift()
          if (failure === 'thrown') throw new Error('auth unreachable')
          return { data: {}, error: failure ? new Error('auth failed') : null }
        },
      },
    },
  } as unknown as SupabaseClient
  const forUser = () => { throw new Error('unexpected user client') }
  return { calls, app: startApp({ supabaseClients: { forUser, forService: () => service } }) }
}

async function send(app: ReturnType<typeof setup>['app'], method: 'GET' | 'DELETE', url: string, payload?: Record<string, unknown>) {
  return (await app).inject({ method, url, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, ...(payload ? { payload } : {}) })
}

describe('account deletion', () => {
  it('names what has to be handed over first', async () => {
    const { app, calls } = setup({ blockers: [BLOCKER] })
    const response = await send(app, 'GET', '/v1/me/account-deletion')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ blockers: [BLOCKER] })
    expect(calls).toEqual([{ name: 'account_deletion_blockers', args: { target: USER_ID } }])
  })

  it('requires a session for both routes', async () => {
    const { app, calls } = setup()
    const running = await app
    expect((await running.inject({ method: 'GET', url: '/v1/me/account-deletion' })).statusCode).toBe(401)
    expect((await running.inject({ method: 'DELETE', url: '/v1/me/account' })).statusCode).toBe(401)
    expect(calls).toEqual([])
  })

  it('deletes the account of the token, whatever the request names', async () => {
    const { app, calls } = setup()
    const response = await send(app, 'DELETE', `/v1/me/account?userId=${OTHER_ID}`, { userId: OTHER_ID })
    expect(response.statusCode).toBe(204)
    expect(calls).toEqual([
      { name: 'delete_account', args: { target: USER_ID, correlation: expect.any(String) } },
      { name: 'deleteUser', args: [USER_ID, true] },
    ])
  })

  it('answers 409 with the blockers and keeps the access', async () => {
    const { app, calls } = setup({ blockers: [BLOCKER] })
    const response = await send(app, 'DELETE', '/v1/me/account')
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'account_deletion_blocked', blockers: [BLOCKER] })
    expect(calls.map((call) => call.name)).not.toContain('deleteUser')
  })

  it.each(['returned', 'thrown'] as const)('answers 502 when the auth service fails (%s) and finishes on the next try', async (failure) => {
    const { app } = setup({ authErrors: [failure] })
    const first = await send(app, 'DELETE', '/v1/me/account')
    expect(first.statusCode).toBe(502)
    expect(first.json()).toMatchObject({ error: 'account_deletion_incomplete' })
    expect((await send(app, 'DELETE', '/v1/me/account')).statusCode).toBe(204)
  })

  it('keeps the access when the database fails', async () => {
    const { app, calls } = setup({ rpcError: 'connection lost' })
    expect((await send(app, 'DELETE', '/v1/me/account')).statusCode).toBe(500)
    expect(calls.map((call) => call.name)).not.toContain('deleteUser')
  })

  it('stops after five tries', async () => {
    const { app } = setup({ blockers: [BLOCKER] })
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await send(app, 'DELETE', '/v1/me/account')).statusCode).toBe(409)
    const response = await send(app, 'DELETE', '/v1/me/account')
    expect(response.statusCode).toBe(429)
    expect(response.json()).toMatchObject({ error: 'rate_limited' })
  })
})
