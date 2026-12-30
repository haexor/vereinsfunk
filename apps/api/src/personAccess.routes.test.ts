import type { SupabaseClient } from '@supabase/supabase-js'
import type { Grant, Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import type { PermissionScope } from './auth.js'
import { assigned, assignmentsOf, DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `64000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const PERSON = id(1)
const ACCOUNT = id(900)
const OTHER_TEAM = id(700)
const at = '2026-01-01T00:00:00+00:00'
const later = '2099-01-01T00:00:00+00:00'

type Row = Record<string, unknown>
const person = (over: Row = {}): Row => ({
  id: PERSON, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, first_name: 'Sam', last_name: 'Köhler', birth_year: 1990, is_minor: false, status: 'active',
  left_at: null, joined_at: null, email: 'sam@example.org', profile_id: ACCOUNT, became_adult_at: null, source_id: null, created_at: at, ...over,
})
const teamRole = (n: number, role: string, over: Row = {}): Row =>
  ({ id: id(n), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, user_id: ACCOUNT, role, expires_at: null, ...over })
const clubRole = (n: number, role: string, over: Row = {}): Row => ({ id: id(n), organization_id: ORGANIZATION_ID, user_id: ACCOUNT, role, expires_at: null, ...over })
const invitation = (n: number, over: Row = {}): Row => ({
  id: id(n), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, email: 'sam@example.org', role: 'player', invited_by: USER_ID, expires_at: later, accepted_at: null, revoked_at: null,
  last_sent_at: at, send_count: 1, created_at: at, directory_person_id: PERSON, ...over,
})

function table(rows: Row[]) {
  let data = rows
  const builder: Record<string, unknown> = {
    select: () => builder, order: () => builder, range: () => builder,
    eq: (column: string, value: unknown) => { data = data.filter((row) => row[column] === value); return builder },
    neq: (column: string, value: unknown) => { data = data.filter((row) => row[column] !== value); return builder },
    is: (column: string, value: unknown) => { data = data.filter((row) => (row[column] ?? null) === value); return builder },
    gt: (column: string, value: string) => { data = data.filter((row) => Date.parse(String(row[column])) > Date.parse(value)); return builder },
    ilike: (column: string, value: string) => { data = data.filter((row) => String(row[column] ?? '').toLowerCase() === value.replaceAll('\\', '').toLowerCase()); return builder },
    maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => resolve({ data, error: null }),
  }
  return builder
}

interface Setup { people?: Row[]; service?: Record<string, Row[]>; rolesAt?: (scope: PermissionScope) => Grant[]; modules?: string[]; email?: string }
const owner = (): Role[] => ['organization_owner']
const admin = (): Role[] => ['organization_admin']
/** Trainer, die zugleich Mannschaftsadmin sind (so uebernimmt die Migration den Bestand). */
const coach = (scope: PermissionScope): Grant[] => (scope.teamId === TEAM_ID ? [{ role: 'team_manager', added: ['member.invite', 'member.remove'], removed: [] }] : [])

async function get(url: string, setup: Setup = {}) {
  const service: Record<string, Row[]> = {
    departments: [{ id: DEPARTMENT_ID, organization_id: ORGANIZATION_ID }],
    teams: [{ id: TEAM_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }, { id: OTHER_TEAM, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }],
    organization_memberships: [], department_memberships: [], team_memberships: [], invitations: [], policy_settings: [], member_review_trust: [], directory_people: setup.people ?? [person()], profiles: [{ id: ACCOUNT, display_name: 'sammy' }],
    consent_records: [], consent_requests: [], ...setup.service,
  }
  const people = (service.directory_people ?? []).map(assigned)
  service.directory_people = people
  service.directory_person_assignments = assignmentsOf(people)
  const read = (source: Record<string, Row[]>) => (name: string) => {
    if (!source[name]) throw new Error(`unexpected table: ${name}`)
    return table(source[name])
  }
  const app = await startApp({
    supabaseClients: {
      forUser: () => ({ from: read({ directory_people: (setup.people ?? [person()]).map(assigned) }) }) as unknown as SupabaseClient,
      forService: () => ({ from: read(service), auth: { admin: { getUserById: async () => ({ data: { user: { email: setup.email ?? 'sam@example.org' } }, error: null }) } } }) as unknown as SupabaseClient,
    },
    roleProvider: { rolesForScope: async (_auth, scope) => (setup.rolesAt ?? admin)(scope) },
    ...(setup.modules ? { moduleStatusProvider: { modulesForScope: async () => ({ enabled: setup.modules, locked: [] }) } as never } : {}),
  })
  return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}
const access = async (setup?: Setup) => (await get(`/v1/people/${PERSON}/record`, setup)).json().access

describe('GET /v1/people/:id/record -- Zugang', () => {
  it('has nothing to say about access to someone who may neither invite nor remove', async () => {
    expect(await access({ rolesAt: () => ['editor'], service: { team_memberships: [teamRole(1, 'player')] } })).toBeNull()
  })

  it('returns the roles with the steps the person asking may take', async () => {
    const body = await access({ service: { team_memberships: [teamRole(1, 'player', { expires_at: later })], organization_memberships: [clubRole(2, 'organization_owner')] } })

    expect(body.hasAccess).toBe(true)
    expect(body.roles).toMatchObject([
      { membershipId: id(2), scope: 'organization', scopeId: ORGANIZATION_ID, role: 'organization_owner', canChangeRole: false, canRemove: false, canSetExpiry: false, changeableTo: [] },
      { membershipId: id(1), scope: 'team', scopeId: TEAM_ID, role: 'player', expiresAt: later, canChangeRole: true, canRemove: true, changeableTo: ['team_manager', 'contributor', 'viewer'] },
    ])
  })

  it('shows a coach the own team only, but says that there is access elsewhere', async () => {
    const service = { team_memberships: [teamRole(1, 'player', { team_id: OTHER_TEAM })], organization_memberships: [clubRole(2, 'social_manager')] }
    const response = await get(`/v1/people/${PERSON}/record`, { rolesAt: coach, service })

    expect(response.json().access).toMatchObject({ hasAccess: true, roles: [] })
    expect(response.body).not.toContain('social_manager')
    expect(response.json().access.grantable.map((group: Row) => group.scopeId)).toEqual([TEAM_ID])
  })

  it('keeps an expired role visible but does not count it as access', async () => {
    expect(await access({ service: { team_memberships: [teamRole(1, 'player', { expires_at: at })] } })).toMatchObject({ hasAccess: false, roles: [{ role: 'player', expiresAt: at }] })
  })

  it('offers no role above the own one and none the person already has', async () => {
    const service = { organization_memberships: [clubRole(1, 'social_manager')] }
    const at = (body: { grantable: Row[] }, scope: string) => body.grantable.find((group) => group.scope === scope)?.roles

    expect(at(await access({ service }), 'organization')).toEqual(['organization_admin', 'organization_viewer'])
    expect(at(await access({ service, rolesAt: owner }), 'organization')).toEqual(['organization_admin', 'billing_admin', 'organization_viewer'])
    expect(at(await access({ service, rolesAt: coach }), 'organization')).toBeUndefined()
  })

  it('offers nothing in a group that must not invite, nor in the teams below it', async () => {
    const blocked = (over: Row) => ({ service: { policy_settings: [{ organization_id: ORGANIZATION_ID, department_id: null, team_id: null, invite_allowed: false, ...over }] } })
    const ids = async (setup: Setup) => (await access(setup)).grantable.map((group: Row) => group.scopeId)

    expect(await ids(blocked({ department_id: DEPARTMENT_ID, team_id: TEAM_ID }))).toEqual([ORGANIZATION_ID, DEPARTMENT_ID, OTHER_TEAM])
    expect(await ids(blocked({ department_id: DEPARTMENT_ID }))).toEqual([ORGANIZATION_ID])
    expect(await ids(blocked({}))).toEqual([])
  })

  it('names open invitations of this person only', async () => {
    const invitations = [invitation(20), invitation(21, { directory_person_id: id(2) }), invitation(22, { accepted_at: at }), invitation(23, { revoked_at: at }), invitation(24, { expires_at: at })]
    expect((await access({ people: [person({ profile_id: null })], service: { invitations } })).invitations.map((row: Row) => row.id)).toEqual([id(20)])
  })

  describe('siblings who share an account', () => {
    const sibling = person({ id: id(2), team_id: OTHER_TEAM })
    const inOtherTeam = { team_memberships: [teamRole(1, 'player', { team_id: OTHER_TEAM })] }

    it('does not blame someone who left for the role of the sibling', async () => {
      expect(await access({ people: [person({ status: 'left' }), sibling], service: inOtherTeam })).toMatchObject({ hasAccess: false, roles: [] })
    })

    it('shows each of them the own role, and roles of no one in particular on both', async () => {
      const service = { team_memberships: [teamRole(1, 'player', { team_id: OTHER_TEAM }), teamRole(2, 'player')], organization_memberships: [clubRole(3, 'organization_viewer')] }
      expect((await access({ people: [person(), sibling], service })).roles.map((role: Row) => role.membershipId)).toEqual([id(3), id(2)])
    })
  })

  it('hides an invitation into a group in which the person asking cannot invite', async () => {
    expect((await access({ rolesAt: coach, service: { invitations: [invitation(20, { team_id: OTHER_TEAM })] } })).invitations).toEqual([])
  })

  it('offers the trust in posts where Social Media is active and the group is managed', async () => {
    const service = {
      team_memberships: [teamRole(1, 'player'), teamRole(2, 'contributor')],
      member_review_trust: [{ id: id(50), organization_id: ORGANIZATION_ID, scope: 'team', department_id: DEPARTMENT_ID, team_id: TEAM_ID, user_id: ACCOUNT, submit_allowed: false, review_requirement: 'always', reason: 'neu dabei', expires_at: null }],
    }

    expect((await access({ service })).trust).toMatchObject([{ scope: 'team', scopeId: TEAM_ID, record: { submitAllowed: false, reviewRequirement: 'always', reason: 'neu dabei' } }])
    expect((await access({ service, modules: ['playerboard'] })).trust).toEqual([])
    expect((await access({ service, rolesAt: coach })).trust).toEqual([])
  })
})

describe('GET /v1/organizations/:id/accounts/:accountId', () => {
  const url = `/v1/organizations/${ORGANIZATION_ID}/accounts/${ACCOUNT}`
  const unlinked = person({ profile_id: null })
  const service = { team_memberships: [teamRole(1, 'player')] }

  it('needs a signed-in person', async () => {
    expect((await (await startApp({})).inject({ method: 'GET', url })).statusCode).toBe(401)
  })

  it('returns the account with its roles and suggests the person with the same address', async () => {
    const response = await get(url, { people: [unlinked, person({ id: id(2), profile_id: null, email: 'other@example.org' })], service, email: 'Sam@Example.org' })

    expect(response.headers['cache-control']).toBe('private, no-store')
    expect(response.json()).toMatchObject({ accountId: ACCOUNT, name: 'sammy', access: { hasAccess: true, roles: [{ role: 'player' }] }, suggestedPerson: { id: PERSON, name: 'Sam Köhler' } })
    expect(response.body.toLowerCase()).not.toContain('@example.org')
  })

  it('suggests nobody when two people share the address or the person already has an account', async () => {
    expect((await get(url, { people: [unlinked, { ...unlinked, id: id(2) }], service })).json().suggestedPerson).toBeNull()
    expect((await get(url, { people: [person({ profile_id: id(901) })], service })).json().suggestedPerson).toBeNull()
  })

  it('answers the same for an unknown account and one whose roles are not visible', async () => {
    expect((await get(url)).statusCode).toBe(404)
    expect((await get(url, { rolesAt: coach, service: { organization_memberships: [clubRole(1, 'social_manager')] } })).statusCode).toBe(404)
    expect((await get(url, { rolesAt: () => [], service })).statusCode).toBe(404)
  })
})

describe('POST /v1/people/:id/account', () => {
  async function connect(result: { data: unknown; error: unknown }, setup: { visible?: boolean } = {}) {
    const calls: unknown[] = []
    const audits: Row[] = []
    const app = await startApp({
      supabaseClients: {
        forUser: () => ({ from: () => table(setup.visible === false ? [] : [person({ profile_id: null })]), rpc: async (name: string, args: unknown) => { calls.push([name, args]); return result } }) as unknown as SupabaseClient,
        forService: () => ({ from: () => ({ insert: async (row: Row) => { audits.push(row); return { error: null } } }) }) as unknown as SupabaseClient,
      },
      roleProvider: { rolesForScope: async () => ['team_manager'] },
    })
    const response = await app.inject({ method: 'POST', url: `/v1/people/${PERSON}/account`, payload: { email: 'eltern@example.org' }, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    return { response, calls, audits }
  }

  it('connects the account of a known address and records it without the address', async () => {
    const { response, calls, audits } = await connect({ data: ACCOUNT, error: null })
    expect(response.statusCode).toBe(204)
    expect(calls).toEqual([['connect_person_account', { target_person_id: PERSON, target_email: 'eltern@example.org' }]])
    expect(audits).toMatchObject([{ action: 'directory_person.account_connected', entity_id: PERSON }])
    expect(JSON.stringify(audits)).not.toContain('eltern@example.org')
  })

  it.each([['insufficient_permission', 403, 'forbidden'], ['account_not_found', 404, 'account_not_found'], ['person_has_account', 409, 'person_has_account']])('answers %s with %i', async (message, status, error) => {
    const { response, audits } = await connect({ data: null, error: { message } })
    expect([response.statusCode, response.json().error, audits]).toEqual([status, error, []])
  })

  it('does not know a person the caller cannot see', async () => {
    const { response, calls } = await connect({ data: ACCOUNT, error: null }, { visible: false })
    expect([response.statusCode, calls]).toEqual([404, []])
  })
})
