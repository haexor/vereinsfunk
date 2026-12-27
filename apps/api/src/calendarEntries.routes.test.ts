import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `63000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const OTHER_TEAM = id(900)
type Row = Record<string, unknown>

const fixtureRow = (over: Row = {}): Row => ({
  id: id(1), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, kind: 'match', competition: null, is_home: true,
  own_team_label: null, opponent_name: 'TuS', kickoff_at: '2027-03-13T13:00:00.000Z', kickoff_time_confirmed: true, venue_name: null, venue_address: null,
  status: 'scheduled', home_score: null, away_score: null, note: 'Treffpunkt 13 Uhr', announcement_dismissed_at: null, result_dismissed_at: null,
  source_id: null, source_updated_at: null, created_by: USER_ID, created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', idempotency_key: null, ...over,
})
const eventRow = (over: Row = {}): Row => ({
  id: id(2), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, title: 'Camp', description: null, category: 'other',
  starts_at: '2027-03-10T17:00:00.000Z', ends_at: '2027-03-10T19:00:00.000Z', all_day: false, location_name: null, location_address: null, registration_url: null,
  status: 'scheduled', invitation_dismissed_at: null, source_id: null, source_updated_at: null, created_by: USER_ID, created_at: '2027-01-01T00:00:00Z',
  updated_at: '2027-01-01T00:00:00Z', idempotency_key: null, ...over,
})

/** Ein kleiner Bestand im Speicher: eq/is filtern wirklich, der Schluessel gegen doppeltes Anlegen ist eindeutig. */
function database(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = { organizations: [{ id: ORGANIZATION_ID, timezone: 'Europe/Berlin' }], fixtures: [], club_events: [], composition_sessions: [], submissions: [], playerboard_veo_matches: [], audit_events: [], ...seed }
  const from = (name: string) => {
    if (!tables[name]) throw new Error(`unexpected table: ${name}`)
    const filters: ((row: Row) => boolean)[] = []
    let write: { kind: 'insert' | 'update' | 'delete'; values?: Row } | null = null
    const run = () => {
      if (write?.kind === 'insert') {
        const values = write.values!
        if (values.idempotency_key && tables[name]!.some((row) => row.idempotency_key === values.idempotency_key)) return { data: null, error: { code: '23505', message: 'duplicate' } }
        const row = { ...(name === 'fixtures' ? fixtureRow({ note: null }) : eventRow()), ...values, id: id(100 + tables[name]!.length) }
        tables[name]!.push(row)
        return { data: [row], error: null }
      }
      const found = tables[name]!.filter((row) => filters.every((matches) => matches(row)))
      if (write?.kind === 'update') found.forEach((row) => Object.assign(row, write!.values))
      if (write?.kind === 'delete') tables[name] = tables[name]!.filter((row) => !found.includes(row))
      return { data: found, error: null }
    }
    const one = async () => { const result = run(); return { data: result.data?.[0] ?? null, error: result.error } }
    const builder: Row = {
      select: () => builder, limit: () => builder,
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return builder },
      is: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return builder },
      insert: (values: Row) => { write = { kind: 'insert', values }; return builder },
      update: (values: Row) => { write = { kind: 'update', values }; return builder },
      delete: () => { write = { kind: 'delete' }; return builder },
      maybeSingle: one, single: one,
      then: (resolve: (value: unknown) => unknown) => resolve(run()),
    }
    return builder
  }
  return { tables, client: { from } as unknown as SupabaseClient }
}

/** Trainer genau einer Mannschaft. */
async function server(seed: Record<string, Row[]> = {}) {
  const db = database(seed)
  const app = await startApp({
    supabaseClients: { forUser: () => db.client, forService: () => db.client },
    roleProvider: { rolesForScope: async (_user, scope) => (scope.teamId === TEAM_ID ? ['team_manager'] : []) },
  })
  const headers = { authorization: `Bearer ${await signAccessToken(USER_ID)}` }
  const send = (method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: Row, key: string | null = 'key-1') =>
    app.inject({ method, url, headers: key ? { ...headers, 'idempotency-key': key } : headers, ...(payload ? { payload } : {}) })
  return { db, app, send }
}

const FIXTURES = `/v1/organizations/${ORGANIZATION_ID}/fixtures`
const EVENTS = `/v1/organizations/${ORGANIZATION_ID}/club-events`
const match = (over: Row = {}): Row => ({ departmentId: DEPARTMENT_ID, teamId: TEAM_ID, opponentName: ' TuS ', isHome: false, venueName: '', date: '2027-03-13', time: '14:00', ownScore: null, opponentScore: null, ...over })
const event = (over: Row = {}): Row => ({ departmentId: DEPARTMENT_ID, teamId: TEAM_ID, title: 'Camp', locationName: null, date: '2027-03-10', lastDate: null, time: '18:00', ...over })

describe('Spiele und Termine von Hand', () => {
  it('needs a signed-in person, a key against double entry and valid fields', async () => {
    const { app, send } = await server()
    expect((await app.inject({ method: 'POST', url: FIXTURES, payload: match() })).statusCode).toBe(401)
    expect((await send('POST', FIXTURES, match(), null)).statusCode).toBe(400)
    for (const wrong of [match({ opponentName: ' ' }), match({ ownScore: 1 }), match({ date: null })]) expect((await send('POST', FIXTURES, wrong)).statusCode).toBe(400)
    expect((await send('POST', EVENTS, event({ lastDate: '2027-03-09' }))).statusCode).toBe(400)
  })

  it('refuses the club, the department and another team', async () => {
    const { db, send } = await server()
    expect((await send('POST', EVENTS, event({ departmentId: null, teamId: null }))).statusCode).toBe(403)
    expect((await send('POST', EVENTS, event({ teamId: null }))).statusCode).toBe(403)
    expect((await send('POST', FIXTURES, match({ teamId: OTHER_TEAM }))).statusCode).toBe(403)
    expect(db.tables.fixtures).toEqual([])
  })

  it('creates a match in the time zone of the club, once per key, and records it without free text', async () => {
    const { db, send } = await server()
    const first = await send('POST', FIXTURES, match())
    expect(first.statusCode).toBe(201)
    expect(first.json()).toMatchObject({ opponentName: 'TuS', venueName: null, kickoffAt: '2027-03-13T13:00:00.000Z', kickoffTimeConfirmed: true, status: 'scheduled', sourceId: null })
    const again = await send('POST', FIXTURES, match())
    expect([again.statusCode, again.json().id]).toEqual([200, first.json().id])
    expect(db.tables.fixtures).toHaveLength(1)
    expect(db.tables.audit_events).toMatchObject([{ action: 'fixture.created', entity_id: first.json().id, metadata: { departmentId: DEPARTMENT_ID, teamId: TEAM_ID } }])
    expect(JSON.stringify(db.tables.audit_events)).not.toContain('TuS')
  })

  it('leaves the kickoff open or without a date and counts summer time', async () => {
    const { send } = await server()
    expect((await send('POST', FIXTURES, match({ time: null }), 'a')).json()).toMatchObject({ kickoffAt: '2027-03-12T23:00:00.000Z', kickoffTimeConfirmed: false })
    expect((await send('POST', FIXTURES, match({ date: null, time: null }), 'b')).json()).toMatchObject({ kickoffAt: null })
    const camp = await send('POST', EVENTS, event({ date: '2027-03-27', lastDate: '2027-03-29', time: null }), 'c')
    expect(camp.json()).toMatchObject({ startsAt: '2027-03-26T23:00:00.000Z', endsAt: '2027-03-29T22:00:00.000Z', allDay: true })
  })

  it('keeps the last day of several days that start at midnight', async () => {
    const { db, send } = await server({ club_events: [eventRow()] })
    expect((await send('POST', EVENTS, event({ date: '2027-03-10', lastDate: '2027-03-11', time: '00:00' }), 'm')).json().endsAt).toBe('2027-03-11T23:00:00.000Z')
    // Auch beim Verschieben einer vorhandenen Uhrzeit auf Mitternacht.
    Object.assign(db.tables.club_events![0]!, { ends_at: '2027-03-11T17:00:00.000Z' })
    await send('PATCH', `/v1/club-events/${id(2)}`, event({ lastDate: '2027-03-11', time: '00:00' }))
    expect(db.tables.club_events![0]!.ends_at).toBe('2027-03-11T23:00:00.000Z')
  })

  it('records the result from the own point of view and takes it back', async () => {
    const { db, send } = await server({ fixtures: [fixtureRow()] })
    const played = await send('PATCH', `/v1/fixtures/${id(1)}`, match({ ownScore: 3, opponentScore: 1 }))
    expect(played.json()).toMatchObject({ status: 'played', isHome: false, homeScore: 1, awayScore: 3 })
    expect(db.tables.fixtures![0]!.note).toBe('Treffpunkt 13 Uhr')
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, match())).json()).toMatchObject({ status: 'scheduled', homeScore: null, awayScore: null })
  })

  it('keeps times it was not asked to change', async () => {
    const { db, send } = await server({ club_events: [eventRow()] })
    expect((await send('PATCH', `/v1/club-events/${id(2)}`, event({ title: 'Neu' }))).statusCode).toBe(200)
    expect(db.tables.club_events![0]).toMatchObject({ title: 'Neu', ends_at: '2027-03-10T19:00:00.000Z' })
  })

  it('cancels and restores without losing the entry', async () => {
    const { send } = await server({ fixtures: [fixtureRow()] })
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, { cancelled: true })).json().status).toBe('cancelled')
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, { cancelled: false })).json().status).toBe('scheduled')
  })

  it('does not move an entry into a group the person cannot manage', async () => {
    const { db, send } = await server({ fixtures: [fixtureRow(), fixtureRow({ id: id(3), team_id: OTHER_TEAM })] })
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, match({ teamId: OTHER_TEAM }))).statusCode).toBe(403)
    expect((await send('PATCH', `/v1/fixtures/${id(3)}`, match())).statusCode).toBe(403)
    expect(db.tables.fixtures!.map((row) => row.team_id)).toEqual([TEAM_ID, OTHER_TEAM])
  })

  it('leaves an entry from a source untouched', async () => {
    const { db, send } = await server({ fixtures: [fixtureRow({ source_id: id(50) })] })
    for (const response of [await send('PATCH', `/v1/fixtures/${id(1)}`, match()), await send('PATCH', `/v1/fixtures/${id(1)}`, { cancelled: true }), await send('DELETE', `/v1/fixtures/${id(1)}`)]) {
      expect([response.statusCode, response.json().error]).toEqual([409, 'managed_by_source'])
    }
    expect(db.tables.fixtures).toEqual([fixtureRow({ source_id: id(50) })])
  })

  it('keeps a cancelled match cancelled when it is corrected', async () => {
    const { send } = await server({ fixtures: [fixtureRow({ status: 'cancelled', home_score: 1, away_score: 3 })] })
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, match({ ownScore: 3, opponentScore: 1, venueName: 'Platz 2' }))).json()).toMatchObject({ status: 'cancelled', venueName: 'Platz 2' })
  })

  it('keeps an unknown home side unknown, with the goals in the order of the source', async () => {
    const { send } = await server({ fixtures: [fixtureRow({ is_home: null, status: 'played', home_score: 1, away_score: 3 })] })
    expect((await send('PATCH', `/v1/fixtures/${id(1)}`, match({ isHome: null, ownScore: 1, opponentScore: 3 }))).json()).toMatchObject({ isHome: null, homeScore: 1, awayScore: 3 })
  })

  it('moves the end of a date along with its start', async () => {
    const { db, send } = await server({ club_events: [eventRow()] })
    await send('PATCH', `/v1/club-events/${id(2)}`, event({ date: '2027-03-11', time: '19:00' }))
    expect(db.tables.club_events![0]).toMatchObject({ starts_at: '2027-03-11T18:00:00.000Z', ends_at: '2027-03-11T20:00:00.000Z' })
  })

  it('does not move an entry with posts or an analysis to another group', async () => {
    const seed = { fixtures: [fixtureRow({ team_id: TEAM_ID })], playerboard_veo_matches: [{ organization_id: ORGANIZATION_ID, fixture_id: id(1) }] }
    const db = database(seed)
    const app = await startApp({ supabaseClients: { forUser: () => db.client, forService: () => db.client }, roleProvider: { rolesForScope: async () => ['department_admin'] } })
    const response = await app.inject({ method: 'PATCH', url: `/v1/fixtures/${id(1)}`, payload: match({ teamId: OTHER_TEAM }), headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    expect([response.statusCode, response.json().error]).toEqual([409, 'group_locked'])
    expect(db.tables.fixtures![0]!.team_id).toBe(TEAM_ID)
  })

  it('does not pretend to save a second attempt that says something else', async () => {
    const { db, send } = await server()
    await send('POST', FIXTURES, match())
    const changed = await send('POST', FIXTURES, match({ time: '15:00' }))
    expect([changed.statusCode, changed.json().error]).toEqual([409, 'already_saved'])
    expect(db.tables.fixtures).toHaveLength(1)
  })

  it('deletes only what nothing refers to', async () => {
    for (const table of ['composition_sessions', 'submissions', 'playerboard_veo_matches']) {
      const { db, send } = await server({ fixtures: [fixtureRow()], [table]: [{ organization_id: ORGANIZATION_ID, fixture_id: id(1) }] })
      const response = await send('DELETE', `/v1/fixtures/${id(1)}`)
      expect([response.statusCode, response.json().error]).toEqual([409, 'entry_in_use'])
      expect(db.tables.fixtures).toHaveLength(1)
    }
    const { db, send } = await server({ club_events: [eventRow()] })
    expect((await send('DELETE', `/v1/club-events/${id(2)}`)).statusCode).toBe(204)
    expect(db.tables.club_events).toEqual([])
    expect((await send('DELETE', `/v1/club-events/${id(2)}`)).statusCode).toBe(404)
  })
})
