import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

// specs/010 US2: Der Kader waehlt nur aus den Personen der Mannschaft aus. Personen entstehen und
// aendern sich allein unter "Mitglieder".
const PLAYER_ID = '18000000-4000-4000-8000-000000000001'
const PERSON_ID = '18000000-4000-4000-8000-000000000002'
const coach: RoleProvider = { async rolesForScope() { return ['team_manager'] } }

function personQuery(person: unknown) {
  const query = { ...chain({ data: [person], error: null }), eq: () => query, maybeSingle: async () => ({ data: person, error: null }), single: async () => ({ data: person, error: null }) }
  return query
}

async function start({ inTeam = true, status = 'active', active = true, email = 'mia@example.local' as string | null } = {}) {
  const inserts: Record<string, unknown>[] = []
  const writes: string[] = []
  const audit: Record<string, unknown>[] = []
  const roster = [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active, has_account: false }]
  const assignments = inTeam ? [{ id: '18000000-4000-4000-8000-000000000003', department_id: DEPARTMENT_ID, team_id: TEAM_ID }] : []
  const person = { id: PERSON_ID, status, email, profile_id: null, birth_year: 2014, assignments }
  const tables: Record<string, unknown> = {
    teams: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID },
    playerboard_players: { id: PLAYER_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, directory_person_id: PERSON_ID, active },
    directory_person_assignments: assignments,
  }
  const rpc = async (name: string) => ({ data: name === 'playerboard_team_roster' ? roster : true, error: null })
  const from = (table: string) => {
    if (table === 'audit_events') return { insert: async (row: Record<string, unknown>) => { audit.push(row); return { error: null } } }
    // Die Kader-Liste liest mehrere Personen, die Schreibrouten genau eine.
    const builder = table === 'directory_people' ? personQuery(person) : chain({ data: tables[table], error: null })
    return {
      ...builder,
      select: () => builder,
      insert: (row: Record<string, unknown>) => { inserts.push(row); return chain({ data: { id: PLAYER_ID }, error: null }) },
      update: () => { writes.push(table); return chain({ data: [{ id: PLAYER_ID }], error: null }) },
    }
  }
  const client = { rpc, from } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: coach, supabaseClients: { forUser: () => client, forService: () => client } })
  const call = async (method: 'GET' | 'PATCH' | 'POST', url: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, ...(payload ? { payload } : {}) })
  return { call, inserts, writes, audit }
}

const add = { teamId: TEAM_ID, directoryPersonId: PERSON_ID }

describe('Person in den Kader aufnehmen', () => {
  it.each([
    ['dabei', {}, null],
    ['nicht mehr in der Mannschaft', { inTeam: false }, 'not_in_team'],
    ['ausgetreten', { status: 'left' }, 'left'],
  ])('sagt dem Trainer, warum jemand nicht eingeladen werden kann: %s', async (_case, options, unavailable) => {
    const { call } = await start(options)
    const response = await call('GET', `/v1/playerboard/teams/${TEAM_ID}/players`)
    expect(response.json()[0].unavailable).toBe(unavailable)
  })

  it('uebernimmt eine Person der Mannschaft', async () => {
    const { call, inserts, audit } = await start()
    const response = await call('POST', '/v1/playerboard/players', add)
    expect(response.statusCode).toBe(201)
    expect(inserts).toEqual([expect.objectContaining({ team_id: TEAM_ID, directory_person_id: PERSON_ID, created_by: USER_ID })])
    expect(audit).toEqual([expect.objectContaining({ action: 'playerboard_player.created', metadata: { teamId: TEAM_ID } })])
  })

  it.each([
    ['ohne Zuordnung zur Mannschaft', { inTeam: false }, 'person_not_in_team'],
    ['nach dem Austritt', { status: 'left' }, 'person_left'],
  ])('lehnt eine Person %s ab', async (_case, options, error) => {
    const { call, inserts, audit } = await start(options)
    const response = await call('POST', '/v1/playerboard/players', add)
    expect([response.statusCode, response.json().error]).toEqual([409, error])
    expect([inserts, audit]).toEqual([[], []])
  })

  it.each([
    ['neue Person', 'POST', '/v1/playerboard/players', { teamId: TEAM_ID, firstName: 'Mia', lastName: 'Keller' }],
    ['Name', 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { firstName: 'Mila' }],
    ['Geburtsjahr', 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { birthYear: 2015 }],
    ['E-Mail', 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { email: 'x@example.local', jerseyNumber: 9 }],
    ['Adresse der Einladung', 'POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, { email: 'x@example.local' }],
  ] as const)('nimmt keine Personenangaben an: %s', async (_case, method, url, payload) => {
    const { call, inserts, writes } = await start()
    const response = await call(method, url, payload)
    expect(response.statusCode).toBe(400)
    expect([inserts, writes]).toEqual([[], []])
  })

  it('verweist ohne Adresse zur Person statt einzuladen', async () => {
    const { call, writes } = await start({ email: null })
    const response = await call('POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, {})
    expect([response.statusCode, response.json().error]).toEqual([422, 'email_required'])
    expect(writes).toEqual([])
  })

  it('laedt Ausgetretene nicht ein', async () => {
    const { call, audit } = await start({ status: 'left' })
    const response = await call('POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, {})
    expect([response.statusCode, response.json().error]).toEqual([409, 'person_left'])
    expect(audit).toEqual([])
  })

  it('aktiviert Ausgetretene nicht wieder', async () => {
    const { call, writes } = await start({ status: 'left', active: false })
    const response = await call('PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { active: true })
    expect([response.statusCode, response.json().error]).toEqual([409, 'person_left'])
    expect(writes).toEqual([])
  })

  it('laesst die Rueckennummer eines noch aktiven Eintrags aendern, auch nach dem Austritt', async () => {
    const { call, writes } = await start({ status: 'left' })
    const response = await call('PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { jerseyNumber: 9, active: true })
    expect(response.statusCode).toBe(200)
    expect(writes).toEqual(['playerboard_players'])
  })
})
