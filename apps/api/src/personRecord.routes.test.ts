import type { SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import { assigned, assignmentsOf, DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `63000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const PERSON = id(1)
type Row = Record<string, unknown>
const at = '2026-01-01T00:00:00+00:00'
const scope = { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null }
const person = (over: Row = {}): Row => ({
  id: PERSON, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, first_name: 'Juna', last_name: 'Becker', birth_year: 2013, is_minor: true, status: 'active',
  left_at: null, joined_at: null, email: null, profile_id: null, became_adult_at: null, source_id: null, created_at: at, ...over,
})
const consent = (n: number, over: Row = {}): Row => ({
  id: id(n), organization_id: ORGANIZATION_ID, directory_person_id: PERSON, pseudonymous_subject_ref: PERSON, scope: 'Fotos', scope_structured: scope, origin: 'paper', source_id: null, signed_at: '2026-01-01',
  signer_name: null, signer_role: 'guardian', guardian_confirmed: true, valid_from: at, valid_until: null, revoked_at: null, revoked_by: null, revocation_reason: null, superseded_by: null, created_at: at, ...over,
})
const request = (n: number, over: Row = {}): Row => ({
  id: id(n), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, directory_person_id: PERSON, recipient_email: 'eltern@example.org', recipient_role: 'guardian', requested_scope: scope, text_version: 'v1',
  status: 'sent', expires_at: '2099-01-01T00:00:00+00:00', responded_at: null, consent_record_id: null, send_count: 1, last_sent_at: at, created_by: USER_ID, created_at: at, ...over,
})

// Der Zugang hat seine eigenen Tests (personAccess.routes.test.ts).
const EMPTY_ACCESS_TABLES = Object.fromEntries(['departments', 'teams', 'organization_memberships', 'department_memberships', 'team_memberships', 'invitations', 'policy_settings', 'member_review_trust'].map((name) => [name, []]))

function table(rows: Row[]) {
  let data = rows
  const builder: Record<string, unknown> = {
    select: () => builder, order: () => builder, range: () => builder, is: () => builder, gt: () => builder,
    eq: (column: string, value: unknown) => { data = data.filter((row) => row[column] === value); return builder },
    maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => resolve({ data, error: null }),
  }
  return builder
}

async function record(setup: { people?: Row[]; consents?: Row[]; requests?: Row[]; roles?: Role[]; modules?: string[] } = {}) {
  const tables = (source: Record<string, Row[]>) => ({ from: (name: string) => {
    if (!source[name]) throw new Error(`unexpected table: ${name}`)
    return table(source[name])
  } }) as unknown as SupabaseClient
  const app = await startApp({
    supabaseClients: {
      forUser: () => tables({ directory_people: (setup.people ?? [person()]).map(assigned) }),
      forService: () => tables({ directory_person_assignments: assignmentsOf(setup.people ?? [person()]), consent_records: setup.consents ?? [], consent_requests: setup.requests ?? [], ...EMPTY_ACCESS_TABLES }),
    },
    roleProvider: { rolesForScope: async () => setup.roles ?? ['department_admin'] },
    ...(setup.modules ? { moduleStatusProvider: { modulesForScope: async () => ({ enabled: setup.modules, locked: [] }) } as never } : {}),
  })
  return app.inject({ method: 'GET', url: `/v1/people/${PERSON}/record`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}

describe('GET /v1/people/:id/record', () => {
  it('needs a signed-in person', async () => {
    const app = await startApp({})
    expect((await app.inject({ method: 'GET', url: `/v1/people/${PERSON}/record` })).statusCode).toBe(401)
  })

  it('answers the same for an unknown person and one that is not visible', async () => {
    const response = await record({ people: [] })
    expect(response.statusCode).toBe(404)
    expect(response.json().error).toBe('not_found')
  })

  it('returns the stored data and the open consent, without caching', async () => {
    const response = await record()

    expect(response.headers['cache-control']).toBe('private, no-store')
    expect(response.json()).toMatchObject({
      person: { id: PERSON, firstName: 'Juna', birthYear: 2013, isMinor: true },
      consent: { state: 'missing', record: null, liveRecordIds: [], openRequest: null, canManage: true },
    })
  })

  it('names the consent that decides and every one a withdrawal has to end', async () => {
    const body = (await record({ consents: [consent(10), consent(11, { valid_until: '2026-02-01T00:00:00+00:00', created_at: '2026-06-01T00:00:00+00:00' }), consent(12, { superseded_by: id(10) }), consent(13, { revoked_at: at })] })).json()

    expect(body.consent).toMatchObject({ state: 'allowed', record: { id: id(10) }, liveRecordIds: [id(10), id(11)] })
  })

  it('does not return consents or requests of another person', async () => {
    const other = { directory_person_id: id(2) }
    expect((await record({ consents: [consent(10, other)], requests: [request(20, other)] })).json().consent).toMatchObject({ state: 'missing', openRequest: null })
  })

  it('shows the address of an open request to consent management only', async () => {
    const requests = [request(20), request(21, { expires_at: '2020-01-01T00:00:00+00:00' })]

    expect((await record({ requests })).json().consent).toMatchObject({ state: 'requested', openRequest: { id: id(20), recipientEmail: 'eltern@example.org' } })
    const coach = await record({ requests, roles: ['team_manager'] })
    expect(coach.json().consent).toMatchObject({ state: 'requested', openRequest: null, canManage: false })
    expect(coach.body).not.toContain('eltern@example.org')
  })

  it('keeps consents from a coach without Social Media', async () => {
    expect((await record({ consents: [consent(10)], roles: ['team_manager'], modules: ['playerboard'] })).json().consent).toBeNull()
  })
})
