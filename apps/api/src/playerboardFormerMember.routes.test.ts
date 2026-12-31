import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

// specs/010: Ein Kadereintrag bleibt als Geschichte stehen, die Daten der Person gehoeren der Mannschaft nicht mehr.
const PLAYER_ID = '17000000-4000-4000-8000-000000000001'
const PERSON_ID = '17000000-4000-4000-8000-000000000002'
const coach: RoleProvider = { async rolesForScope() { return ['team_manager'] } }

async function start() {
  const writes: string[] = []
  const roster = [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active: false, has_account: false }]
  const tables: Record<string, unknown> = {
    teams: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID },
    playerboard_players: { id: PLAYER_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, directory_person_id: PERSON_ID },
    directory_people: [{ id: PERSON_ID, email: 'mia@example.local', profile_id: null, birth_year: 2014, assignments: [] }],
    directory_person_assignments: [],
  }
  const rpc = async (name: string) => ({ data: name === 'playerboard_team_roster' ? roster : true, error: null })
  const service = {
    rpc,
    from: (table: string) => ({
      ...chain({ data: tables[table], error: null }),
      update: () => { writes.push(table); return chain({ data: null, error: null }) },
    }),
  } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: coach, supabaseClients: { forUser: () => service, forService: () => service } })
  const call = async (method: 'GET' | 'PATCH' | 'POST', url: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, ...(payload ? { payload } : {}) })
  return { call, writes }
}

describe('PlayerBoard after someone left the team', () => {
  it('shows the name only, without address and birth year', async () => {
    const { call } = await start()
    const response = await call('GET', `/v1/playerboard/teams/${TEAM_ID}/players`)
    expect(response.json()[0]).toMatchObject({ firstName: 'Mia', email: null, birthYear: null })
  })

  it.each([
    ['reactivating the entry', 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { active: true }],
    ['changing the person', 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { email: 'x@example.local' }],
    ['inviting the person', 'POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, {}],
  ] as const)('refuses %s without writing', async (_case, method, url, payload) => {
    const { call, writes } = await start()
    const response = await call(method, url, payload)
    expect([response.statusCode, response.json().error]).toEqual([409, 'person_not_in_team'])
    expect(writes).toEqual([])
  })
})
