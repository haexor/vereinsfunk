import type { SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '@vereinsfunk/authorization'
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import { signAccess } from './routes/matchspace.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, moduleStatusProviderWith, signAccessToken, startApp } from './testSupport.js'

// POST /v1/teams/:teamId/matchspace/access (specs/007-matchspace-modul, contracts/api.md).

const SECRET = 'm'.repeat(32)

function clients(team: object | null = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }): SupabaseClientFactory {
  const service = { from: () => chain({ data: team, error: null }) } as unknown as SupabaseClient
  return { forUser: () => service, forService: () => service }
}

async function access(options: { roles?: Role[]; enabled?: boolean; team?: object | null; configured?: boolean } = {}) {
  if (options.configured !== false) {
    vi.stubEnv('MATCHSPACE_URL', 'https://matchspace.example')
    vi.stubEnv('MATCHSPACE_SECRET', SECRET)
  }
  const app = await startApp({
    roleProvider: { async rolesForScope() { return options.roles ?? ['player'] } },
    moduleStatusProvider: moduleStatusProviderWith(options.enabled === false ? [] : ['matchspace']),
    supabaseClients: clients(options.team),
  })
  return app.inject({ method: 'POST', url: `/v1/teams/${TEAM_ID}/matchspace/access`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}

afterEach(() => vi.unstubAllEnvs())

describe('Matchspace access token', () => {
  it('signs a ten minute token for the team in the format the service checks', async () => {
    const response = await access()
    expect(response.statusCode).toBe(200)
    const body = response.json() as { token: string; expiresAt: string; baseUrl: string }
    const [payload, signature] = body.token.split('.') as [string, string]
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { team: string; exp: number }
    expect(claims.team).toBe(TEAM_ID)
    expect(claims.exp * 1000).toBe(Date.parse(body.expiresAt))
    expect(claims.exp - Date.now() / 1000).toBeGreaterThan(590)
    expect(signature).toBe(createHmac('sha256', SECRET).update(payload).digest('base64url'))
    expect(body.baseUrl).toBe('https://matchspace.example')
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('matches the example of the Matchspace service', () => {
    expect(signAccess('team-a', 100, 's'.repeat(32))).toMatch(/^eyJ0ZWFtIjoidGVhbS1hIiwiZXhwIjoxMDB9\.[A-Za-z0-9_-]{43}$/)
  })

  it('answers 404 without the right to see the team, also when the module is off', async () => {
    expect((await access({ roles: ['viewer'] })).statusCode).toBe(404)
    expect((await access({ roles: [], enabled: false })).statusCode).toBe(404)
    expect((await access({ team: null })).statusCode).toBe(404)
  })

  it('answers 403 module_disabled to an entitled person when the module is off', async () => {
    const response = await access({ enabled: false })
    expect([response.statusCode, response.json().error]).toEqual([403, 'module_disabled'])
  })

  it('does not offer Matchspace without a configured service', async () => {
    expect((await access({ configured: false })).statusCode).toBe(503)
  })
})
