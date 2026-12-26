import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupabaseClientFactory } from './app.js'
import { chain, grantingRoleProvider, ORGANIZATION_ID, signAccessToken, startApp, USER_ID } from './testSupport.js'

function clientsRecording(filters: unknown[][]): SupabaseClientFactory {
  const assets = chain({ data: [], error: null })
  const recording: unknown = new Proxy(assets, {
    get: (target, name: string) => name === 'then' ? target.then : (...parameters: unknown[]) => { filters.push([name, ...parameters]); return recording },
  })
  const from = (table: string) => table === 'media_assets' ? recording : chain({ data: [{ id: 'mitgliedschaft' }], error: null })
  return { forUser: () => ({ from }) as unknown as SupabaseClient, forService: () => ({ from }) as unknown as SupabaseClient } as SupabaseClientFactory
}

async function listMedia(query: string) {
  const filters: unknown[][] = []
  const app = await startApp({ roleProvider: grantingRoleProvider, supabaseClients: clientsRecording(filters) })
  const response = await app.inject({ url: `/v1/media-assets?organizationId=${ORGANIZATION_ID}${query}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { status: response.statusCode, filters }
}

describe('GET /v1/media-assets', () => {
  it('limits the list to media of the whole club before it is cut to 60 rows', async () => {
    const { status, filters } = await listMedia('&clubWideOnly=true')

    expect(status).toBe(200)
    const wholeClub = filters.findIndex(([name, column, value]) => name === 'is' && column === 'department_id' && value === null)
    expect(wholeClub).toBeGreaterThan(-1)
    expect(wholeClub).toBeLessThan(filters.findIndex(([name]) => name === 'limit'))
  })

  it('still lists the media of all departments without it', async () => {
    expect((await listMedia('')).filters.some(([name]) => name === 'is')).toBe(false)
  })
})
