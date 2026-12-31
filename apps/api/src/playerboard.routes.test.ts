import type { SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import type { RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, moduleStatusProviderWith, signAccessToken, startApp } from './testSupport.js'

// Paket 052, PR 2: PlayerBoard-API. Die Fakes bedienen nur die Lesungen, die eine Route vor ihrer
// Rechtepruefung braucht (Mannschaft, Training, Foto, Kader-Eintrag ueber den Service-Client) --
// jede weitere Tabelle wirft, damit ein Schreibzugriff vor der Pruefung im Test auffliegt.
// Die Datei bleibt vorerst ueber 500 Zeilen, weil alle Routen dieselben strikten Fakes nutzen.
// Folgeschritt: Fakes in testSupport auslagern, dann Lese-, Schreib- und Einladungsfaelle trennen.

const TRAINING_ID = '52000000-5000-4000-8000-000000000001'
const PLAYER_ID = '52000000-3000-4000-8000-000000000001'
const PERSON_ID = '52000000-2000-4000-8000-000000000001'
const PHOTO_ID = '52000000-7000-4000-8000-000000000001'
const CATEGORY_ID = '52000000-4000-4000-8000-000000000001'
/** Interne IDs, die die Info-Funktion nur an die API liefert. */
const PUBLIC_IDS = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID }

/** Erstellt einen Rollen-Provider, der fuer jeden abgefragten Scope dieselben Testrollen liefert. */
function rolesProvider(roles: Role[]): RoleProvider {
  return { async rolesForScope() { return roles } }
}

interface FakeOptions {
  userRpc?: Record<string, { data: unknown; error: unknown }>
  serviceRpc?: Record<string, { data: unknown; error: unknown }>
  userTables?: Record<string, unknown>
  serviceTables?: Record<string, unknown>
  audit?: Record<string, unknown>[]
  /** Sammelt Name und Argumente jedes RPC-Aufrufs des Service-Clients. */
  rpcCalls?: { name: string; args: unknown }[]
}

/**
 * Erstellt getrennte Nutzer- und Service-Fakes mit expliziten Tabellen- und RPC-Antworten.
 * Unbekannte Zugriffe werfen; Audit-Eintraege werden optional gesammelt.
 */
function clients(options: FakeOptions = {}): SupabaseClientFactory {
  const baseService: Record<string, unknown> = {
    teams: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }, directory_person_assignments: [{ id: '52000000-6000-4000-8000-000000000001', department_id: DEPARTMENT_ID, team_id: TEAM_ID }],
    playerboard_trainings: { id: TRAINING_ID, team_id: TEAM_ID },
    playerboard_players: { id: PLAYER_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, directory_person_id: PERSON_ID },
    playerboard_training_photos: {
      id: PHOTO_ID, training_id: TRAINING_ID, storage_path: `${ORGANIZATION_ID}/${TEAM_ID}/${TRAINING_ID}/${PHOTO_ID}.jpg`, content_type: 'image/jpeg',
      size_bytes: 1000, public: false, consent_review_status: 'pending', all_recognizable_people_listed: false, uploaded_at: '2026-10-08T10:00:00Z', upload_completed_at: null,
    },
    playerboard_point_categories: { id: CATEGORY_ID, organization_id: ORGANIZATION_ID, scope: 'organization', department_id: null, team_id: null, name: 'Fairness', active: true, sort_order: 0, value_min: 0, value_max: 5 },
    ...options.serviceTables,
  }
  const table = (tables: Record<string, unknown>, label: string) => (name: string) => {
    if (name === 'audit_events') return { insert: async (row: Record<string, unknown>) => { options.audit?.push(row); return { error: null } } }
    if (!(name in tables)) throw new Error(`unexpected ${label} table in test fake: ${name}`)
    return chain({ data: tables[name], error: null })
  }
  const rpc = (calls: Record<string, { data: unknown; error: unknown }>, label: string, log?: { name: string; args: unknown }[]) => async (name: string, args?: unknown) => {
    log?.push({ name, args })
    if (!(name in calls)) throw new Error(`unexpected ${label} rpc in test fake: ${name}`)
    return calls[name]
  }
  return {
    forUser: () => ({ from: table(options.userTables ?? {}, 'user'), rpc: rpc(options.userRpc ?? {}, 'user') }) as unknown as SupabaseClient,
    forService: () => ({ from: table(baseService, 'service'), rpc: rpc(options.serviceRpc ?? {}, 'service', options.rpcCalls) }) as unknown as SupabaseClient,
  }
}

/** Sendet eine injizierte HTTP-Testanfrage mit einem signierten Token fuer USER_ID und optionalem Payload. */
async function call(app: Awaited<ReturnType<typeof startApp>>, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) {
  const token = await signAccessToken(USER_ID)
  return app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}) })
}

// Jede Schreibroute: Mannschaft/Training/Foto aufloesen, dann requirePermission auf training.manage
// bzw. playerboard.manage -- ein Spieler hat beides nicht, ein abgeschaltetes Modul sperrt alle.
const writeRoutes: { name: string; method: 'POST' | 'PATCH' | 'PUT' | 'DELETE'; url: string; payload?: unknown }[] = [
  { name: 'create player', method: 'POST', url: '/v1/playerboard/players', payload: { teamId: TEAM_ID, firstName: 'Mia', lastName: 'Keller' } },
  { name: 'update player', method: 'PATCH', url: `/v1/playerboard/players/${PLAYER_ID}`, payload: { jerseyNumber: 7 } },
  { name: 'remove player', method: 'DELETE', url: `/v1/playerboard/players/${PLAYER_ID}` },
  { name: 'invite player', method: 'POST', url: `/v1/playerboard/players/${PLAYER_ID}/invite`, payload: {} },
  { name: 'create training', method: 'POST', url: '/v1/playerboard/trainings', payload: { teamId: TEAM_ID, trainingDate: '2026-10-07' } },
  { name: 'update training', method: 'PATCH', url: `/v1/playerboard/trainings/${TRAINING_ID}`, payload: { status: 'saved' } },
  { name: 'delete training', method: 'DELETE', url: `/v1/playerboard/trainings/${TRAINING_ID}` },
  { name: 'save points', method: 'PUT', url: `/v1/playerboard/trainings/${TRAINING_ID}/points`, payload: { entries: [] } },
  { name: 'reserve photo upload', method: 'POST', url: `/v1/playerboard/trainings/${TRAINING_ID}/photos`, payload: { contentType: 'image/jpeg', sizeBytes: 1000 } },
  { name: 'complete photo', method: 'POST', url: `/v1/playerboard/photos/${PHOTO_ID}/complete` },
  { name: 'publish photo', method: 'PUT', url: `/v1/playerboard/photos/${PHOTO_ID}/public`, payload: { public: true } },
  { name: 'delete photo', method: 'DELETE', url: `/v1/playerboard/photos/${PHOTO_ID}` },
  { name: 'create category', method: 'POST', url: '/v1/playerboard/categories', payload: { scope: 'team', scopeId: TEAM_ID, name: 'Tore' } },
  { name: 'update category', method: 'PATCH', url: `/v1/playerboard/categories/${CATEGORY_ID}`, payload: { active: false } },
  { name: 'delete category', method: 'DELETE', url: `/v1/playerboard/categories/${CATEGORY_ID}` },
  { name: 'update settings', method: 'PUT', url: '/v1/playerboard/settings', payload: { scope: 'team', scopeId: TEAM_ID, patch: { publicPointsEnabled: true } } },
]

describe('PlayerBoard write routes', () => {
  for (const route of writeRoutes) {
    it(`${route.name}: 403 forbidden for a player`, async () => {
      const app = await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: clients() })
      const response = await call(app, route.method, route.url, route.payload)
      expect(response.statusCode).toBe(403)
      expect(response.json()).toMatchObject({ error: 'forbidden' })
    })

    it(`${route.name}: 403 module_disabled when PlayerBoard is off`, async () => {
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: clients(), moduleStatusProvider: moduleStatusProviderWith(['social_media']) })
      const response = await call(app, route.method, route.url, route.payload)
      expect(response.statusCode).toBe(403)
      expect(response.json()).toMatchObject({ error: 'module_disabled', module: 'playerboard' })
    })
  }

  it('review: 403 for a player, module_disabled does not apply to consent.manage holders', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: clients() })
    const response = await call(app, 'POST', `/v1/playerboard/photos/${PHOTO_ID}/review`, { people: [], allRecognizablePeopleListed: true, makePublic: false })
    expect(response.statusCode).toBe(403)
  })
})

describe('PlayerBoard read routes', () => {
  it('reject a member without sight of the stats with 403', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: clients({ userRpc: { playerboard_can_view_stats: { data: false, error: null } } }) })
    for (const url of [`/v1/playerboard/teams/${TEAM_ID}/players`, `/v1/playerboard/teams/${TEAM_ID}/trainings`, `/v1/playerboard/teams/${TEAM_ID}/ranking`, `/v1/playerboard/trainings/${TRAINING_ID}`]) {
      const response = await call(app, 'GET', url)
      expect(response.statusCode, url).toBe(403)
      expect(response.json()).toMatchObject({ error: 'forbidden' })
    }
  })

  it('answer module_disabled before checking the stats visibility', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: clients(), moduleStatusProvider: moduleStatusProviderWith([]) })
    const response = await call(app, 'GET', `/v1/playerboard/teams/${TEAM_ID}/ranking`)
    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({ error: 'module_disabled' })
  })

  it('maps the ranking with shared ranks from the database', async () => {
    const app = await startApp({
      roleProvider: rolesProvider(['player']),
      supabaseClients: clients({ userRpc: {
        playerboard_can_view_stats: { data: true, error: null },
        playerboard_team_ranking: { data: [
          { player_id: PLAYER_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, rank: '1', total: '5', category_totals: { [CATEGORY_ID]: 5 } },
          { player_id: '52000000-3000-4000-8000-000000000002', first_name: 'Jonas', last_name: 'Albers', jersey_number: null, rank: '1', total: '5', category_totals: {} },
        ], error: null },
      } }),
    })
    const response = await call(app, 'GET', `/v1/playerboard/teams/${TEAM_ID}/ranking?from=2026-07-01`)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual([
      { playerId: PLAYER_ID, firstName: 'Mia', lastName: 'Keller', jerseyNumber: 7, rank: 1, total: 5, categoryTotals: { [CATEGORY_ID]: 5 } },
      { playerId: '52000000-3000-4000-8000-000000000002', firstName: 'Jonas', lastName: 'Albers', jerseyNumber: null, rank: 1, total: 5, categoryTotals: {} },
    ])
  })

  it('shows e-mail addresses and birth years to coaches only', async () => {
    const roster = { data: [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active: true, has_account: false }], error: null }
    const fakes = clients({
      userRpc: { playerboard_can_view_stats: { data: true, error: null }, playerboard_team_roster: roster },
      serviceTables: { directory_people: [{ id: PERSON_ID, email: 'mia@example.local', birth_year: 2014, assignments: [{ team_id: TEAM_ID }] }] },
    })
    const asPlayer = await call(await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: fakes }), 'GET', `/v1/playerboard/teams/${TEAM_ID}/players`)
    expect(asPlayer.json()[0]).not.toHaveProperty('email')
    expect(asPlayer.json()[0]).not.toHaveProperty('birthYear')
    const asCoach = await call(await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes }), 'GET', `/v1/playerboard/teams/${TEAM_ID}/players`)
    expect(asCoach.json()[0]).toMatchObject({ email: 'mia@example.local', birthYear: 2014, isSelf: false })
  })

  it('marks the squad entry linked to the caller as isSelf', async () => {
    const roster = { data: [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active: true, has_account: true }], error: null }
    const app = await startApp({
      roleProvider: rolesProvider(['player']),
      supabaseClients: clients({
        userRpc: { playerboard_can_view_stats: { data: true, error: null }, playerboard_team_roster: roster },
        serviceTables: { directory_people: [{ id: PERSON_ID, email: 'mia@example.local', profile_id: USER_ID }] },
      }),
    })
    const response = await call(app, 'GET', `/v1/playerboard/teams/${TEAM_ID}/players`)
    expect(response.json()[0]).toMatchObject({ isSelf: true })
    expect(response.json()[0]).not.toHaveProperty('email')
  })

  // Regression: die Notizen aller Trainings einer Mannschaft gingen in EIN .in() -- nach einigen
  // hundert Trainings riss die URL die Gateway-Grenze, die Liste antwortete mit 500.
  it('loads the notes of a long training list in batches', async () => {
    const trainings = Array.from({ length: 250 }, (_, index) => ({
      id: `52000000-5000-4000-8000-${String(index).padStart(12, '0')}`, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID,
      training_date: '2026-10-01', title: null, status: 'saved', created_at: '2026-10-01T10:00:00Z',
    }))
    const noteBatches: number[] = []
    const fakes = clients({ userRpc: { playerboard_can_view_stats: { data: true, error: null } }, userTables: { playerboard_trainings: trainings } })
    const user = fakes.forUser('token') as unknown as { from: (name: string) => unknown; rpc: unknown }
    fakes.forUser = () => ({
      rpc: user.rpc,
      from: (name: string) => name === 'playerboard_training_notes'
        ? { select: () => ({ in: (_column: string, ids: string[]) => {
            noteBatches.push(ids.length)
            return chain({ data: ids.map((id) => ({ training_id: id, note: `Notiz ${id.slice(-3)}` })), error: null })
          } }) }
        : user.from(name),
    }) as unknown as SupabaseClient
    const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes })
    const response = await call(app, 'GET', `/v1/playerboard/teams/${TEAM_ID}/trainings`)
    expect(response.statusCode).toBe(200)
    expect(noteBatches).toEqual([100, 100, 50])
    const body = response.json() as { id: string; note: string | null }[]
    expect(body).toHaveLength(250)
    expect(body.at(-1)).toMatchObject({ note: 'Notiz 249' })
  })
})

describe('PlayerBoard coach flows', () => {
  it('creates a new person and squad entry in one RPC, deriving minority from the birth year', async () => {
    const calls: Record<string, unknown>[] = []
    const audit: Record<string, unknown>[] = []
    const fakes = clients({
      audit,
      userRpc: { playerboard_team_roster: { data: [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active: true, has_account: false }], error: null } },
      serviceTables: { directory_people: [{ id: PERSON_ID, email: null, profile_id: null }] },
    })
    const service = fakes.forService()
    fakes.forService = () => ({
      ...service,
      from: service.from.bind(service),
      rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, ...args }); return { data: { id: PLAYER_ID }, error: null } },
    }) as unknown as SupabaseClient
    const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes })
    const response = await call(app, 'POST', '/v1/playerboard/players', { teamId: TEAM_ID, firstName: 'Mia', lastName: 'Keller', birthYear: new Date().getFullYear() - 12, jerseyNumber: 7 })
    expect(response.statusCode).toBe(201)
    expect(calls).toEqual([expect.objectContaining({ name: 'playerboard_create_player', target_team_id: TEAM_ID, target_is_minor: true, target_jersey_number: 7 })])
    expect(response.json()).toMatchObject({ id: PLAYER_ID, firstName: 'Mia', jerseyNumber: 7, email: null })
    expect(audit).toEqual([expect.objectContaining({ action: 'playerboard_player.created' })])
  })

  describe('updating the person data of a squad entry', () => {
    const roster = { data: [{ player_id: PLAYER_ID, directory_person_id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', jersey_number: 7, position: null, active: true, has_account: false }], error: null }

    /** Fake, dessen Service-Client Updates an directory_people mitschreibt und sonst wie clients() antwortet. */
    function recordingClients(updates: Record<string, unknown>[], audit: Record<string, unknown>[], origin: { source_id: string | null; external_id: string | null } = { source_id: null, external_id: null }) {
      const person = { id: PERSON_ID, first_name: 'Mia', last_name: 'Keller', email: null, profile_id: null, birth_year: 2014, assignments: [{ team_id: TEAM_ID }], ...origin }
      const responseRoster = { data: [{ ...roster.data[0] }], error: null }
      const fakes = clients({
        audit, userRpc: { playerboard_team_roster: responseRoster },
        serviceTables: { directory_people: [person] },
      })
      const service = fakes.forService()
      fakes.forService = () => ({
        ...service,
        from: (name: string) => name === 'directory_people'
          ? {
              select: (columns: string) => chain({ data: columns.includes('source_id') ? person : [person], error: null }),
              update: (row: Record<string, unknown>) => {
                updates.push(row)
                Object.assign(person, row)
                Object.assign(responseRoster.data[0]!, { first_name: person.first_name, last_name: person.last_name })
                return chain({ data: null, error: null })
              },
            }
          : service.from(name),
      }) as unknown as SupabaseClient
      return fakes
    }

    it('writes name and birth year to the directory person and derives minority from the year', async () => {
      const updates: Record<string, unknown>[] = []
      const audit: Record<string, unknown>[] = []
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: recordingClients(updates, audit) })
      const birthYear = new Date().getFullYear() - 12
      const response = await call(app, 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { firstName: 'Mia', lastName: 'Keller-Schmidt', birthYear })
      expect(response.statusCode).toBe(200)
      expect(updates).toEqual([expect.objectContaining({ first_name: 'Mia', last_name: 'Keller-Schmidt', birth_year: birthYear, is_minor: true, source_updated_at: expect.any(String) })])
      expect(response.json()).toMatchObject({ id: PLAYER_ID, lastName: 'Keller-Schmidt', birthYear })
      expect(audit).toEqual([expect.objectContaining({ action: 'playerboard_player.updated', metadata: { fields: ['first_name', 'last_name', 'birth_year'] } })])
    })

    it('keeps the stored minority flag when the birth year is cleared', async () => {
      const updates: Record<string, unknown>[] = []
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: recordingClients(updates, []) })
      const response = await call(app, 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { birthYear: null })
      expect(response.statusCode).toBe(200)
      expect(updates).toHaveLength(1)
      expect(updates[0]).toMatchObject({ birth_year: null })
      expect(updates[0]).not.toHaveProperty('is_minor')
      expect(response.json()).toMatchObject({ birthYear: null })
    })

    it.each(['firstName', 'lastName', 'birthYear'] as const)('rejects changing %s of an import without an external ID before any writes', async (field) => {
      const updates: Record<string, unknown>[] = []
      const audit: Record<string, unknown>[] = []
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: recordingClients(updates, audit, { source_id: 'source-1', external_id: null }) })
      const response = await call(app, 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { [field]: field === 'birthYear' ? 2015 : 'Korrigiert', jerseyNumber: 9 })
      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({ error: 'import_identity_required' })
      expect(updates).toEqual([])
      expect(audit).toEqual([])
    })

    it('allows identity corrections when the import has a stable external ID', async () => {
      const updates: Record<string, unknown>[] = []
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: recordingClients(updates, [], { source_id: 'source-1', external_id: 'member-1' }) })
      const response = await call(app, 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { lastName: 'Keller-Schmidt' })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ lastName: 'Keller-Schmidt' })
    })

    it('rejects an empty last name', async () => {
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: recordingClients([], []) })
      const response = await call(app, 'PATCH', `/v1/playerboard/players/${PLAYER_ID}`, { lastName: '  ' })
      expect(response.statusCode).toBe(400)
    })
  })

  it('maps trigger errors of the points RPC to 422', async () => {
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ userRpc: { playerboard_set_training_points: { data: null, error: { message: 'point_value_out_of_range' } } } }),
    })
    const response = await call(app, 'PUT', `/v1/playerboard/trainings/${TRAINING_ID}/points`, { entries: [{ playerId: PLAYER_ID, categoryId: CATEGORY_ID, value: 99 }] })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: 'point_value_out_of_range' })
  })

  it('rejects duplicate player/category pairs in one save', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: clients() })
    const entry = { playerId: PLAYER_ID, categoryId: CATEGORY_ID, value: 1 }
    const response = await call(app, 'PUT', `/v1/playerboard/trainings/${TRAINING_ID}/points`, { entries: [entry, entry] })
    expect(response.statusCode).toBe(400)
  })

  it('asks for an e-mail when inviting a player without one', async () => {
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ serviceTables: { directory_people: { email: null, profile_id: null } } }),
    })
    const response = await call(app, 'POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, {})
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: 'email_required' })
  })

  it('does not invite a player who already has an account', async () => {
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ serviceTables: { directory_people: { email: 'mia@example.local', profile_id: USER_ID } } }),
    })
    const response = await call(app, 'POST', `/v1/playerboard/players/${PLAYER_ID}/invite`, {})
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'player_has_account' })
  })

  // Spieler und Punktestaende werden atomar entfernt; pgTAP prueft die Kaskade in der Datenbank.
  it('deletes a player with points through playerboard_delete_player', async () => {
    const audit: Record<string, unknown>[] = []
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ audit, serviceRpc: { playerboard_delete_player: { data: 'deleted', error: null } } }),
    })
    const response = await call(app, 'DELETE', `/v1/playerboard/players/${PLAYER_ID}`)
    expect(response.statusCode).toBe(204)
    expect(audit).toEqual([expect.objectContaining({
      action: 'playerboard_player.removed',
      metadata: { teamId: TEAM_ID },
    })])
  })

  it('deletes a player without points through playerboard_delete_player', async () => {
    const audit: Record<string, unknown>[] = []
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ audit, serviceRpc: { playerboard_delete_player: { data: 'deleted', error: null } } }),
    })
    const response = await call(app, 'DELETE', `/v1/playerboard/players/${PLAYER_ID}`)
    expect(response.statusCode).toBe(204)
    expect(audit).toEqual([expect.objectContaining({ action: 'playerboard_player.removed' })])
  })

  it('returns not found when the player disappears before the atomic delete', async () => {
    const audit: Record<string, unknown>[] = []
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ audit, serviceRpc: { playerboard_delete_player: { data: 'not_found', error: null } } }),
    })
    const response = await call(app, 'DELETE', `/v1/playerboard/players/${PLAYER_ID}`)
    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ error: 'not_found' })
    expect(audit).toEqual([])
  })

  it('rejects public team page settings outside a team', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['organization_admin']), supabaseClients: clients() })
    const response = await call(app, 'PUT', '/v1/playerboard/settings', { scope: 'organization', scopeId: ORGANIZATION_ID, patch: { publicPlayerNameFormat: 'initials' } })
    expect(response.statusCode).toBe(400)
  })

  // Regression: jede 23505 beim ersten Speichern einer Ebene galt als "Slug vergeben". Zwei
  // gleichzeitige erste Speicherungen derselben Mannschaft scheitern aber am Unique-Index der Ebene.
  describe('saving team settings concurrently', () => {
    const SETTINGS_ID = '52000000-8000-4000-8000-000000000001'
    const teamSettings = {
      scope: 'team', department_id: DEPARTMENT_ID, team_id: TEAM_ID, season_start: null, stats_visibility: null, overridable_fields: [],
      team_categories_allowed: null, public_sharing_allowed: null, public_trainings_enabled: null, public_points_enabled: null, public_veo_stats_enabled: null, public_photos_enabled: null,
      public_player_name_format: 'initials', public_slug: 'u13',
    }

    /** Erste Suche findet keine Zeile, die zweite die inzwischen angelegte; der Insert scheitert mit insertError. */
    function racingClients(insertError: { code: string; message: string }, updates: unknown[]) {
      const lookups: unknown[] = [null, { id: SETTINGS_ID }]
      const fakes = clients({ serviceTables: { organizations: { name: 'SV Beispiel', slug: 'sv-beispiel' }, departments: { slug: 'fussball' }, teams: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'U13' } } })
      const service = fakes.forService() as unknown as { from: (name: string) => unknown; rpc: unknown }
      fakes.forService = () => ({
        rpc: service.rpc,
        from: (name: string) => {
          if (name !== 'playerboard_settings') return service.from(name)
          const builder = chain({ data: [teamSettings], error: null })
          builder.maybeSingle = async () => ({ data: lookups.shift() ?? null, error: null })
          return builder
        },
      }) as unknown as SupabaseClient
      fakes.forUser = () => ({
        from: (name: string) => {
          if (name !== 'playerboard_settings') throw new Error(`unexpected user table in test fake: ${name}`)
          return {
            insert: () => chain({ data: null, error: insertError }),
            update: (values: unknown) => { updates.push(values); return chain({ data: [{ id: SETTINGS_ID }], error: null }) },
          }
        },
      }) as unknown as SupabaseClient
      return fakes
    }

    it('writes into the row a concurrent first save just created', async () => {
      const updates: unknown[] = []
      const fakes = racingClients({ code: '23505', message: 'duplicate key value violates unique constraint "playerboard_settings_team_unique"' }, updates)
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes })
      const response = await call(app, 'PUT', '/v1/playerboard/settings', { scope: 'team', scopeId: TEAM_ID, patch: { publicPlayerNameFormat: 'full_name' } })
      expect(response.statusCode).toBe(200)
      expect(updates).toEqual([expect.objectContaining({ public_player_name_format: 'full_name' })])
    })

    it('retries a unique conflict and writes the team name format', async () => {
      const updates: unknown[] = []
      const fakes = racingClients({ code: '23505', message: 'duplicate key value violates unique constraint "playerboard_settings_team_unique"' }, updates)
      const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes })
      const response = await call(app, 'PUT', '/v1/playerboard/settings', { scope: 'team', scopeId: TEAM_ID, patch: { publicPlayerNameFormat: 'first_name_last_initial' } })
      expect(response.statusCode).toBe(200)
      expect(updates).toEqual([expect.objectContaining({ public_player_name_format: 'first_name_last_initial' })])
    })
  })

  it('reports invalid photo consents with the affected people', async () => {
    const invalid = [{ directoryPersonId: PERSON_ID, consentRecordId: '52000000-6000-4000-8000-000000000002' }]
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({ userRpc: { playerboard_review_photo_consent: { data: null, error: { message: 'photo_consent_invalid', details: JSON.stringify(invalid) } } } }),
    })
    const response = await call(app, 'POST', `/v1/playerboard/photos/${PHOTO_ID}/review`, {
      people: invalid, allRecognizablePeopleListed: true, makePublic: true,
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: 'photo_consent_invalid', invalid })
  })

  it('requires the explicit confirmation that every recognizable person is listed', async () => {
    const app = await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: clients() })
    const response = await call(app, 'POST', `/v1/playerboard/photos/${PHOTO_ID}/review`, { people: [], allRecognizablePeopleListed: false, makePublic: true })
    expect(response.statusCode).toBe(400)
  })

  // Paket 052, PR 3: Einwilligungsstand des Kaders fuer die Trainer-Oberflaeche.
  it('lists the photo consent of the squad for coaches only', async () => {
    const consents = { data: [
      { player_id: PLAYER_ID, directory_person_id: PERSON_ID, consent_record_id: '52000000-6000-4000-8000-000000000001' },
      { player_id: '52000000-3000-4000-8000-000000000002', directory_person_id: '52000000-2000-4000-8000-000000000002', consent_record_id: null },
    ], error: null }
    const fakes = clients({ serviceRpc: { playerboard_team_photo_consents: consents } })
    const url = `/v1/playerboard/teams/${TEAM_ID}/photo-consents`

    const asPlayer = await call(await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: fakes }), 'GET', url)
    expect(asPlayer.statusCode).toBe(403)
    const playerModuleOff = await call(await startApp({ roleProvider: rolesProvider(['player']), supabaseClients: fakes, moduleStatusProvider: moduleStatusProviderWith([]) }), 'GET', url)
    expect(playerModuleOff.statusCode).toBe(403)
    expect(playerModuleOff.json()).toMatchObject({ error: 'forbidden' })
    const moduleOff = await call(await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes, moduleStatusProvider: moduleStatusProviderWith(['social_media']) }), 'GET', url)
    expect(moduleOff.json()).toMatchObject({ error: 'module_disabled' })
    const asCoach = await call(await startApp({ roleProvider: rolesProvider(['team_manager']), supabaseClients: fakes }), 'GET', url)
    expect(asCoach.statusCode).toBe(200)
    expect(asCoach.json()).toEqual([
      { playerId: PLAYER_ID, directoryPersonId: PERSON_ID, consentRecordId: '52000000-6000-4000-8000-000000000001' },
      { playerId: '52000000-3000-4000-8000-000000000002', directoryPersonId: '52000000-2000-4000-8000-000000000002', consentRecordId: null },
    ])
  })

  it('returns the share path of a team with a public slug', async () => {
    const empty = { public_trainings_enabled: null, public_points_enabled: null, public_veo_stats_enabled: null, public_photos_enabled: null, public_player_name_format: 'initials', public_slug: null }
    const app = await startApp({
      roleProvider: rolesProvider(['team_manager']),
      supabaseClients: clients({
        userTables: { organization_memberships: [], department_memberships: [], team_memberships: [{ id: 'membership' }] },
        serviceTables: {
          organizations: { name: 'SV Beispiel', slug: 'sv-beispiel' },
          departments: [{ id: DEPARTMENT_ID, name: 'Fussball', slug: 'fussball' }],
          teams: [{ id: TEAM_ID, name: 'U13', department_id: DEPARTMENT_ID }],
          playerboard_settings: [
            { scope: 'organization', department_id: null, team_id: null, season_start: null, stats_visibility: null, overridable_fields: [], team_categories_allowed: null, public_sharing_allowed: null, ...empty },
            { scope: 'team', department_id: DEPARTMENT_ID, team_id: TEAM_ID, season_start: null, stats_visibility: null, overridable_fields: [], team_categories_allowed: null, public_sharing_allowed: null, ...empty, public_slug: 'u13' },
          ],
        },
      }),
    })
    const response = await call(app, 'GET', `/v1/organizations/${ORGANIZATION_ID}/playerboard/settings`)
    expect(response.statusCode).toBe(200)
    const entries = response.json() as { scope: string; publicPath: string | null; canEdit: boolean }[]
    expect(entries.map((entry) => [entry.scope, entry.publicPath])).toEqual([['organization', null], ['department', null], ['team', '/mannschaft/sv-beispiel/fussball/u13']])
  })
})

describe('PlayerBoard public team page', () => {
  /** Erstellt Service-RPC-Fakes fuer die oeffentliche Mannschaftsinfo und optionale weitere Antworten. */
  function publicClients(info: unknown[], extra: Record<string, { data: unknown; error: unknown }> = {}) {
    return clients({
      serviceRpc: { playerboard_public_team_info: { data: info, error: null }, ...extra },
      serviceTables: {
        organizations: { id: ORGANIZATION_ID, timezone: 'Europe/Berlin' },
        playerboard_settings: [
          { scope: 'organization', department_id: null, team_id: null, season_start: '2024-08-01', stats_visibility: null, overridable_fields: [], team_categories_allowed: null, public_sharing_allowed: null, public_trainings_enabled: null, public_points_enabled: null, public_veo_stats_enabled: null, public_photos_enabled: null, public_player_name_format: 'initials', public_slug: null },
          { scope: 'team', department_id: DEPARTMENT_ID, team_id: TEAM_ID, season_start: null, stats_visibility: null, overridable_fields: [], team_categories_allowed: null, public_sharing_allowed: null, public_trainings_enabled: null, public_points_enabled: true, public_veo_stats_enabled: null, public_photos_enabled: null, public_player_name_format: 'initials', public_slug: 'u13' },
        ],
        organization_brand_profiles: { primary_color: '#0b3d91', accent_color: '#ffcc00', allow_department_overrides: true, locked_fields: [] },
        department_brand_profiles: null,
        team_brand_profiles: null,
      },
    })
  }

  it('answers 404 for an unknown or closed team page, without authentication', async () => {
    const app = await startApp({ supabaseClients: publicClients([]) })
    const response = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13' })
    expect(response.statusCode).toBe(404)
  })

  it('rejects malformed slugs as not found', async () => {
    const app = await startApp({ supabaseClients: publicClients([]) })
    const response = await app.inject({ method: 'GET', url: '/v1/public/playerboard/SV%20Nordstadt/u13' })
    expect(response.statusCode).toBe(404)
  })

  it('serves the ranking with labels only and hides switched-off tabs', async () => {
    const info = [{ organization_name: 'SV Nordstadt', team_name: 'U13', points_enabled: true, trainings_enabled: false, veo_stats_enabled: false, photos_enabled: false, ...PUBLIC_IDS }]
    const app = await startApp({ supabaseClients: publicClients(info, {
      playerboard_public_ranking: { data: [{ rank: '1', label: '#7 M. K.', total: '5', category_totals: [{ category: 'Fairness', points: 5 }] }], error: null },
    }) })
    const team = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13' })
    expect(team.json()).toMatchObject({ organizationName: 'SV Nordstadt', teamName: 'U13', tabs: { points: true, trainings: false, veoStats: false, photos: false }, brand: { primaryColor: '#0b3d91', accentColor: '#ffcc00' } })
    // Saisonbeginn des Vereins (1. August) als Anfang der laufenden Saison.
    expect(team.json().seasonFrom).toMatch(/^\d{4}-08-01$/)
    const ranking = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/ranking' })
    expect(ranking.json()).toEqual([{ rank: 1, label: '#7 M. K.', total: 5, categories: [{ category: 'Fairness', points: 5 }] }])
    const photos = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/photos' })
    expect(photos.statusCode).toBe(404)
    const veo = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/veo' })
    expect(veo.statusCode).toBe(404)
    const trainings = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/trainings' })
    expect(trainings.statusCode).toBe(404)
  })

  it('serves Veo matches with labels and the club timezone when the tab is on', async () => {
    const info = [{ organization_name: 'SV Nordstadt', team_name: 'U13', points_enabled: false, trainings_enabled: false, veo_stats_enabled: true, photos_enabled: false, ...PUBLIC_IDS }]
    const match = {
      kickoffAt: '2026-09-05T10:00:00+00:00', opponentName: 'Gegner', isHome: false, ownScore: 1, opponentScore: 3,
      teamStats: [{ teamAssociation: 'own', statType: 'football_shots_total', category: 'attacking', value: 9 }],
      players: [{ jerseyNumber: 7, label: '#7 M. K.', stats: [{ statType: 'sprints_total', category: 'physical', value: 4 }] }],
    }
    const app = await startApp({ supabaseClients: publicClients(info, { playerboard_public_veo_stats: { data: [match], error: null } }) })
    const team = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13' })
    expect(team.json()).toMatchObject({ tabs: { points: false, trainings: false, veoStats: true, photos: false }, timezone: 'Europe/Berlin' })
    const veo = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/veo' })
    expect(veo.statusCode).toBe(200)
    expect(veo.json()).toEqual([match])
    expect(JSON.stringify(veo.json())).not.toMatch(/playerId|directoryPersonId|matchedManually|firstName|lastName|email/)
  })

  it('serves saved trainings with anonymous labels and no person fields', async () => {
    const trainingId = '52000000-5000-4000-8000-000000000001'
    const info = [{ organization_name: 'SV Nordstadt', team_name: 'U13', points_enabled: false, trainings_enabled: true, veo_stats_enabled: false, photos_enabled: false, ...PUBLIC_IDS }]
    const detail = {
      trainingDate: '2026-10-22',
      entries: [{ label: '#7 M. K.', category: 'Fairness', value: 5 }],
    }
    const app = await startApp({ supabaseClients: publicClients(info, {
      playerboard_public_trainings: { data: [{ training_id: trainingId, training_date: '2026-10-22' }], error: null },
      playerboard_public_training: { data: detail, error: null },
    }) })
    const team = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13' })
    expect(team.json()).toMatchObject({ tabs: { points: false, trainings: true, veoStats: false, photos: false } })
    const list = await app.inject({ method: 'GET', url: '/v1/public/playerboard/sv-nordstadt/fussball/u13/trainings' })
    expect(list.json()).toEqual([{ id: trainingId, trainingDate: '2026-10-22' }])
    const selected = await app.inject({ method: 'GET', url: `/v1/public/playerboard/sv-nordstadt/fussball/u13/trainings/${trainingId}` })
    expect(selected.json()).toEqual(detail)
    expect(JSON.stringify(selected.json())).not.toMatch(/playerId|directoryPersonId|profileId|email|firstName|lastName|name/)
    expect(JSON.stringify(selected.json())).toContain('#7 M. K.')
  })
})
