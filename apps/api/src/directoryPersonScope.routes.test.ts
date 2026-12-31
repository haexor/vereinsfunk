import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, denyingRoleProvider, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from './auth.js'

const PERSON_ID = '14000000-3000-4000-8000-000000000021'
const ASSIGNMENT_ID = '14000000-3000-4000-8000-000000000041'
const teamManagerRoleProvider: RoleProvider = { async rolesForScope(_auth, scope) { return scope.teamId === TEAM_ID ? ['team_manager'] : [] } }

function personRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PERSON_ID, organization_id: ORGANIZATION_ID, first_name: 'Mia', last_name: 'Muster', birth_year: null, is_minor: false,
    status: 'active', left_at: null, joined_at: null, email: null, profile_id: null, became_adult_at: null, source_id: null, created_at: '2026-08-01T00:00:00Z', ...overrides,
  }
}

async function send(input: { method: 'POST' | 'PATCH'; payload: Record<string, unknown>; stored?: Record<string, unknown>; roleProvider?: RoleProvider; team?: Record<string, unknown> | null; taken?: boolean; membership?: { id: string }[]; isExpired?: boolean }) {
  let written: Record<string, unknown> | undefined
  const write = (row: Record<string, unknown>) => { written = row; return chain({ data: personRow(row), error: null }) }
  const service = {
    from: (table: string) => {
      if (table === 'directory_people') return { insert: write, update: write, select: () => chain({ data: input.taken ? [{ id: 'other' }] : [], error: null }) }
      if (table === 'directory_person_assignments') return {
        select: () => chain({ data: input.stored?.department_id ? [{ id: ASSIGNMENT_ID, department_id: input.stored.department_id, team_id: input.stored.team_id ?? null }] : [], error: null }),
        insert: (row: Record<string, unknown>) => chain({ data: { id: ASSIGNMENT_ID, ...row }, error: null }),
      }
      if (table === 'teams') return chain({ data: input.team === undefined ? { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'U13' } : input.team, error: null })
      return { insert: async () => ({ error: null }) }
    },
  } as unknown as SupabaseClient
  // teams/departments liefern einer reinen Mannschaftsrolle unter RLS keine Zeile.
  // or() ist die Frage nach der Frist: Bei einer abgelaufenen Aufgabe bleibt danach nichts uebrig.
  const expired = { select: () => expired, eq: () => expired, or: () => chain({ data: [], error: null }), limit: async () => ({ data: input.membership ?? [], error: null }) }
  const user = { from: (table: string) => input.isExpired && table.endsWith('_memberships') ? expired : chain({ data: table === 'directory_people' ? personRow(input.stored) : table.endsWith('_memberships') ? input.membership ?? [] : null, error: null }) } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: input.roleProvider ?? organizationManagerRoleProvider, supabaseClients: { forUser: () => user, forService: () => service } })
  const response = await app.inject({
    method: input.method, url: input.method === 'POST' ? `/v1/organizations/${ORGANIZATION_ID}/directory-people` : `/v1/directory-people/${PERSON_ID}`,
    headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, payload: input.payload,
  })
  return { statusCode: response.statusCode, error: (response.json() as { error?: string }).error, written }
}

describe('PATCH /v1/directory-people/:id -- Minderjaehrigkeit', () => {
  it.each([
    ['the birth year is cleared', { birthYear: null, email: 'mia@example.local' }, { birth_year: 2015, is_minor: true }, true],
    ['the person never had a birth year', { birthYear: null, email: 'mia@example.local' }, { is_minor: true }, true],
    ['an adult birth year becomes known', { birthYear: 1980 }, { is_minor: true }, false],
    ['the caller lowers it explicitly without a birth year', { birthYear: null, isMinor: false }, { is_minor: true }, false],
    ['the caller raises it', { isMinor: true }, { birth_year: 1980, is_minor: false }, true],
    ['an adult loses the birth year', { birthYear: null }, { birth_year: 1980, is_minor: false }, false],
  ])('stores the right flag when %s', async (_case, payload, stored, expected) => {
    const result = await send({ method: 'PATCH', payload, stored })
    expect(result.statusCode).toBe(200)
    expect(result.written).toMatchObject({ is_minor: expected })
  })
})

describe('PATCH /v1/directory-people/:id -- Importidentitaet', () => {
  it.each([{ firstName: 'Mila' }, { lastName: 'Neu' }, { birthYear: 2015 }])('rejects %o for an import without an external ID before any writes', async (payload) => {
    const result = await send({ method: 'PATCH', payload, stored: { source_id: 'source-1', external_id: null } })
    expect([result.statusCode, result.error, result.written]).toEqual([409, 'import_identity_required', undefined])
  })

  it('allows the correction when the import has a stable external ID', async () => {
    const result = await send({ method: 'PATCH', payload: { lastName: 'Neu' }, stored: { source_id: '14000000-3000-4000-8000-000000000051', external_id: 'member-1' } })
    expect(result.statusCode).toBe(200)
  })
})

describe('Verzeichnis mit reiner Mannschaftsrolle', () => {
  const target = { departmentId: DEPARTMENT_ID, teamId: TEAM_ID }

  it('creates and changes a person in the own team although RLS hides the team row', async () => {
    const created = await send({ method: 'POST', payload: { firstName: 'Mia', lastName: 'Muster', ...target }, roleProvider: teamManagerRoleProvider })
    expect(created.statusCode).toBe(201)
    const patched = await send({ method: 'PATCH', payload: { lastName: 'Neu' }, stored: { department_id: DEPARTMENT_ID, team_id: TEAM_ID }, roleProvider: teamManagerRoleProvider })
    expect(patched.statusCode).toBe(200)
  })

  it('still refuses a caller without a role, and a team of another club', async () => {
    const denied = await send({ method: 'POST', payload: { firstName: 'Mia', lastName: 'Muster', ...target }, roleProvider: denyingRoleProvider })
    expect(denied.statusCode).toBe(403)
    const foreign = await send({
      method: 'POST', payload: { firstName: 'Mia', lastName: 'Muster', ...target }, roleProvider: teamManagerRoleProvider,
      team: { organization_id: '90000000-1000-4000-8000-000000000099', department_id: DEPARTMENT_ID, name: 'U13' },
    })
    expect(foreign.statusCode).toBe(400)
    expect([denied.written, foreign.written]).toEqual([undefined, undefined])
  })
})

describe('PATCH /v1/directory-people/:id -- Konto verbinden', () => {
  const ACCOUNT = '14000000-3000-4000-8000-000000000031'
  const connect = (stored: Record<string, unknown>, taken: boolean) =>
    send({ method: 'PATCH', payload: { profileId: ACCOUNT }, stored, taken, membership: [{ id: ACCOUNT }] })

  it('connects a member with a person who has no account', async () => {
    const result = await connect({}, false)
    expect(result.statusCode).toBe(200)
    expect(result.written).toMatchObject({ profile_id: ACCOUNT })
  })

  it('refuses an account that belongs to someone else, and a person who has another account', async () => {
    const taken = await connect({}, true)
    const replaced = await connect({ profile_id: '14000000-3000-4000-8000-000000000032' }, false)
    expect([taken.statusCode, taken.error, replaced.statusCode, replaced.error]).toEqual([409, 'account_has_person', 409, 'person_has_account'])
    expect([taken.written, replaced.written]).toEqual([undefined, undefined])
  })

  it('also connects an account whose roles have all expired', async () => {
    const result = await send({ method: 'PATCH', payload: { profileId: ACCOUNT }, membership: [{ id: ACCOUNT }], isExpired: true })
    expect([result.statusCode, result.written]).toMatchObject([200, { profile_id: ACCOUNT }])
  })

  it('separates the account again', async () => {
    const result = await send({ method: 'PATCH', payload: { profileId: null }, stored: { profile_id: ACCOUNT } })
    expect(result.statusCode).toBe(200)
    expect(result.written).toMatchObject({ profile_id: null })
  })
})

describe('POST /v1/organizations/:id/directory-people -- Doppelte', () => {
  const payload = { firstName: 'Mia', lastName: 'Muster', birthYear: 2015 }

  it('points out a person with the same name and birth year without revealing anything about them', async () => {
    const result = await send({ method: 'POST', payload, taken: true })
    expect([result.statusCode, result.error, result.written]).toEqual([409, 'person_exists', undefined])
  })

  it('creates the person anyway when asked to', async () => {
    const result = await send({ method: 'POST', payload: { ...payload, allowDuplicate: true }, taken: true })
    expect(result.statusCode).toBe(201)
  })
})
