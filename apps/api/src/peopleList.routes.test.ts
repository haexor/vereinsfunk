import type { SupabaseClient } from '@supabase/supabase-js'
import type { Grant, Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import type { PermissionScope } from './auth.js'
import { assigned, assignmentsOf, DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `62000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const OTHER_TEAM = id(700)
const OTHER_DEPARTMENT = id(701)
const OTHER_ORGANIZATION = id(702)

type Row = Record<string, unknown>
const person = (n: number, name: string, over: Row = {}): Row => {
  const [first, last] = name.split(' ')
  return { id: id(n), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, first_name: first, last_name: last, is_minor: false, status: 'active', profile_id: null, ...over }
}
const consent = (n: number, over: Row = {}): Row => ({
  id: id(n + 300), organization_id: ORGANIZATION_ID, directory_person_id: id(n), signer_role: 'self', guardian_confirmed: false, valid_from: '2026-01-01T00:00:00Z', valid_until: null, revoked_at: null, superseded_by: null, created_at: '2026-01-01T00:00:00Z',
  scope_structured: { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null }, ...over,
})
const teamRole = (n: number, userId: string, role: string, teamId = TEAM_ID, departmentId = DEPARTMENT_ID): Row =>
  ({ id: id(n + 400), organization_id: ORGANIZATION_ID, department_id: departmentId, team_id: teamId, user_id: userId, role, expires_at: null })

/** Filtert wirklich und liefert wie PostgREST hoechstens 1000 Zeilen je Seite. */
function table(rows: Row[]) {
  let data = rows
  const builder: Record<string, unknown> = {
    select: () => builder, order: () => builder,
    eq: (column: string, value: unknown) => { data = data.filter((row) => row[column] === value); return builder },
    is: (column: string, value: unknown) => { data = data.filter((row) => (row[column] ?? null) === value); return builder },
    gt: (column: string, value: string) => { data = data.filter((row) => String(row[column]) > value); return builder },
    in: (column: string, values: unknown[]) => { data = data.filter((row) => values.includes(row[column])); return builder },
    or: () => { data = data.filter((row) => !row.expires_at || String(row.expires_at) > new Date().toISOString()); return builder },
    range: (from: number, to: number) => { data = data.slice(from, Math.min(to + 1, from + 1000)); return builder },
    then: (resolve: (value: unknown) => unknown) => resolve({ data, error: null }),
  }
  return builder
}

interface Setup { people?: Row[]; service?: Record<string, Row[]>; rolesAt?: (scope: PermissionScope) => Grant[]; modules?: string[]; failing?: string }
const manager = (): Role[] => ['organization_admin']
/** Trainer, die zugleich Mannschaftsadmin sind (so uebernimmt die Migration den Bestand). */
const coach = (scope: PermissionScope): Grant[] => (scope.teamId === TEAM_ID ? [{ role: 'team_manager', added: ['member.invite', 'member.remove'], removed: [] }] : [])

async function call(path: string, setup: Setup) {
  // Was RLS der Person zeigt, steht in people; alles andere liest die API mit Service-Rechten.
  const service: Record<string, Row[]> = {
    departments: [{ id: DEPARTMENT_ID, organization_id: ORGANIZATION_ID }, { id: OTHER_DEPARTMENT, organization_id: ORGANIZATION_ID }, { id: id(703), organization_id: OTHER_ORGANIZATION }],
    teams: [{ id: TEAM_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }, { id: OTHER_TEAM, organization_id: ORGANIZATION_ID, department_id: OTHER_DEPARTMENT }],
    organization_memberships: [], department_memberships: [], team_memberships: [], profiles: [], consent_records: [], consent_requests: [], invitations: [], ...setup.service,
  }
  const people = (setup.people ?? []).map(assigned)
  service.directory_people = (service.directory_people ?? []).map(assigned)
  service.directory_person_assignments = assignmentsOf(people)
  const read = (source: Record<string, Row[]>) => (name: string) => {
    if (!source[name]) throw new Error(`unexpected table: ${name}`)
    if (name === setup.failing) return { ...table([]), select: () => { throw new Error('database down') } }
    return table(source[name])
  }
  const app = await startApp({
    supabaseClients: {
      forUser: () => ({ from: read({ directory_people: people }) }) as unknown as SupabaseClient,
      forService: () => ({ from: read(service) }) as unknown as SupabaseClient,
    },
    roleProvider: { rolesForScope: async (_auth, scope) => (setup.rolesAt ?? manager)(scope) },
    ...(setup.modules ? { moduleStatusProvider: { modulesForScope: async () => ({ enabled: setup.modules, locked: [] }) } as never } : {}),
  })
  return app.inject({ method: 'GET', url: `/v1/organizations/${ORGANIZATION_ID}/${path}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}

async function list(query: string, setup: Setup = {}) {
  const response = await call(`people?${query}`, setup)
  const body = response.json() as { items: Row[]; counts: Row; hasMore: boolean }
  return { response, body, names: response.statusCode === 200 ? body.items.map((item) => item.name) : [] }
}

describe('GET /v1/organizations/:id/people', () => {
  it('needs a signed-in person', async () => {
    const app = await startApp({})
    expect((await app.inject({ method: 'GET', url: `/v1/organizations/${ORGANIZATION_ID}/people` })).statusCode).toBe(401)
  })

  it('is not stored by browsers and proxies', async () => {
    expect((await list('')).response.headers['cache-control']).toBe('private, no-store')
  })

  it('refuses someone without a right to people in the chosen group', async () => {
    expect((await list('', { rolesAt: () => [] })).response.statusCode).toBe(403)
    expect((await list('', { rolesAt: () => ['editor'] })).response.statusCode).toBe(403)
    expect((await list(`departmentId=${OTHER_DEPARTMENT}&teamId=${OTHER_TEAM}`, { rolesAt: coach })).response.statusCode).toBe(403)
  })

  it('does not accept a group of another club or a team of another department', async () => {
    expect((await list(`departmentId=${id(703)}`)).response.statusCode).toBe(404)
    expect((await list(`departmentId=${DEPARTMENT_ID}&teamId=${OTHER_TEAM}`)).response.statusCode).toBe(404)
    expect((await list(`teamId=${TEAM_ID}`)).response.statusCode).toBe(400)
  })

  it('lists people of the chosen group by last name', async () => {
    const people = [person(1, 'Alex Zimmer'), person(2, 'Mika Öztürk', { team_id: null }), person(3, 'Noa Adler', { department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM })]

    expect((await list('', { people })).names).toEqual(['Noa Adler', 'Mika Öztürk', 'Alex Zimmer'])
    expect((await list(`departmentId=${DEPARTMENT_ID}`, { people })).names).toEqual(['Mika Öztürk', 'Alex Zimmer'])
    expect((await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, { people })).names).toEqual(['Alex Zimmer'])
  })

  it('shows a person and the linked account as one row with the name of the directory', async () => {
    const account = id(900)
    const { body } = await list('', {
      people: [person(1, 'Sam Köhler', { profile_id: account })],
      service: { team_memberships: [teamRole(1, account, 'team_manager')], profiles: [{ id: account, display_name: 'sammy' }] },
    })

    expect(body.items).toEqual([{
      personId: id(1), accountId: account, name: 'Sam Köhler', groups: [{ departmentId: DEPARTMENT_ID, teamId: TEAM_ID }], hasAccess: true, hasLeft: false, invited: false, accessExpired: false,
      roles: [{ scope: 'team', scopeId: TEAM_ID, role: 'team_manager' }], consent: 'missing',
    }])
  })

  it('keeps an account without a person as its own row, without a consent state', async () => {
    const account = id(900)
    const { body } = await list('', {
      service: { organization_memberships: [{ id: id(1), organization_id: ORGANIZATION_ID, user_id: account, role: 'organization_owner', expires_at: null }], profiles: [{ id: account, display_name: 'Lena Brandt' }] },
    })

    expect(body.items).toMatchObject([{ personId: null, accountId: account, name: 'Lena Brandt', hasAccess: true, consent: null, roles: [{ scope: 'organization', role: 'organization_owner' }] }])
    expect(body.counts).toEqual({ all: 1, consentOpen: 0, withAccess: 1 })
  })

  it('does not count an expired role as access', async () => {
    const account = id(900)
    const { body } = await list('', {
      people: [person(1, 'Sam Köhler', { profile_id: account })],
      service: { team_memberships: [{ ...teamRole(1, account, 'team_manager'), expires_at: '2026-01-01T00:00:00Z' }] },
    })

    expect(body.items).toMatchObject([{ hasAccess: false, roles: [] }])
  })

  it('shows a coach the roles of the own team only', async () => {
    const [own, both, foreign] = [id(900), id(901), id(902)]
    const { body, names } = await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, {
      rolesAt: coach,
      people: [person(1, 'Juna Becker', { profile_id: both })],
      service: {
        organization_memberships: [{ id: id(1), organization_id: ORGANIZATION_ID, user_id: both, role: 'organization_admin', expires_at: null }],
        team_memberships: [teamRole(1, own, 'player'), teamRole(2, both, 'player'), teamRole(3, both, 'team_manager', OTHER_TEAM, OTHER_DEPARTMENT), teamRole(4, foreign, 'player', OTHER_TEAM, OTHER_DEPARTMENT)],
        profiles: [{ id: own, display_name: 'Ari Own' }, { id: both, display_name: 'Both' }, { id: foreign, display_name: 'Foreign' }],
      },
    })

    expect(names).toEqual(['Juna Becker', 'Ari Own'])
    expect(body.items.flatMap((item) => item.roles as Row[])).toEqual([{ scope: 'team', scopeId: TEAM_ID, role: 'player' }, { scope: 'team', scopeId: TEAM_ID, role: 'player' }])
  })

  it('never mixes in consents of another club', async () => {
    const { body } = await list('', { people: [person(1, 'Juna Becker')], service: { consent_records: [consent(1, { organization_id: OTHER_ORGANIZATION })] } })

    expect(body.items).toMatchObject([{ consent: 'missing' }])
  })

  it('counts and filters open consents and accounts', async () => {
    const account = id(900)
    const people = [person(1, 'Juna Becker'), person(2, 'Levi Hoffmann', { profile_id: account }), person(3, 'Noa Petersen'), person(4, 'Robin Schäfer')]
    const service = {
      team_memberships: [teamRole(1, account, 'player')],
      consent_records: [consent(2), consent(4, { revoked_at: '2026-02-01T00:00:00Z' })],
      consent_requests: [
        { id: id(1), organization_id: ORGANIZATION_ID, directory_person_id: id(3), status: 'sent', expires_at: '2099-01-01T00:00:00Z' },
        { id: id(2), organization_id: ORGANIZATION_ID, directory_person_id: id(1), status: 'sent', expires_at: '2020-01-01T00:00:00Z' },
      ],
    }

    const all = await list('', { people, service })
    expect(all.body.items.map((item) => item.consent)).toEqual(['missing', 'allowed', 'requested', 'refused'])
    expect(all.body.counts).toEqual({ all: 4, consentOpen: 2, withAccess: 1 })
    const open = await list('filter=consent_open', { people, service })
    expect(open.names).toEqual(['Juna Becker', 'Noa Petersen'])
    expect(open.body.counts).toEqual(all.body.counts)
    expect((await list('filter=with_access', { people, service })).names).toEqual(['Levi Hoffmann'])
  })

  it('takes the latest declined request as a decision', async () => {
    const declined = (n: number, at: string): Row => ({ id: id(n), organization_id: ORGANIZATION_ID, directory_person_id: id(1), status: 'declined', expires_at: '2026-02-01T00:00:00Z', responded_at: at })
    const { body } = await list('', {
      people: [person(1, 'Juna Becker')],
      service: {
        consent_requests: [declined(10, '2026-11-01T00:00:00Z'), declined(11, '2026-01-10T00:00:00Z')],
        consent_records: [consent(1, { valid_until: '2026-06-01T00:00:00Z', created_at: '2026-03-01T00:00:00Z' })],
      },
    })

    expect(body).toMatchObject({ items: [{ consent: 'refused' }], counts: { consentOpen: 0 } })
  })

  it('keeps siblings with one account apart', async () => {
    const account = id(900)
    const setup = {
      people: [person(1, 'Ida Lang', { profile_id: account }), person(2, 'Ole Lang', { profile_id: account, department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM })],
      service: { team_memberships: [teamRole(1, account, 'player'), teamRole(2, account, 'player', OTHER_TEAM, OTHER_DEPARTMENT)] },
    }

    expect((await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, setup)).body).toMatchObject({ items: [{ name: 'Ida Lang', roles: [{ scopeId: TEAM_ID }] }], counts: { all: 1, consentOpen: 1, withAccess: 1 } })
    expect((await list('', setup)).body.items.map((item) => (item.roles as Row[]).map((role) => role.scopeId))).toEqual([[TEAM_ID], [OTHER_TEAM]])
  })

  // Der Zugang gehoert hier dem Geschwisterkind, das geblieben ist.
  it('does not blame a sibling who left for the access of the one who stayed', async () => {
    const account = id(900)
    const stayed = person(1, 'Ida Lang', { profile_id: account })
    const left = person(2, 'Ole Lang', { profile_id: account, status: 'left', department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM })
    const here = teamRole(1, account, 'player')

    expect((await list('filter=with_access', { people: [stayed, left], service: { team_memberships: [here] } })).names).toEqual(['Ida Lang'])
    expect((await list('filter=with_access', { people: [stayed, left], service: { team_memberships: [here, teamRole(2, account, 'player', OTHER_TEAM, OTHER_DEPARTMENT)] } })).names).toEqual(['Ida Lang', 'Ole Lang'])
  })

  it('hides consents where Social Media is off for a coach', async () => {
    const setup = { rolesAt: coach, people: [person(1, 'Juna Becker')], service: { consent_records: [consent(1)] } }
    const query = `departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`

    expect((await list(query, { ...setup, modules: ['social_media'] })).body).toMatchObject({ items: [{ consent: 'allowed' }], counts: { consentOpen: 0 } })
    expect((await list(query, { ...setup, modules: ['playerboard'] })).body).toMatchObject({ items: [{ consent: null }], counts: { consentOpen: null } })
  })

  it('finds names regardless of case, accents and order', async () => {
    const people = [person(1, 'Sam Köhler'), person(2, 'Juna Becker')]

    expect((await list('q=kohler', { people })).names).toEqual(['Sam Köhler'])
    expect((await list('q=K%C3%B6hler%20sam', { people })).names).toEqual(['Sam Köhler'])
    const none = await list('q=niemand', { people })
    expect(none.names).toEqual([])
    expect(none.body.counts).toMatchObject({ all: 2 })
  })

  it('leaves out people who left unless the search asks for them', async () => {
    const setup = { people: [person(1, 'Sam Köhler', { status: 'left' })] }

    expect((await list('', setup)).body).toMatchObject({ items: [], counts: { all: 0, consentOpen: 0, withAccess: 0 } })
    expect((await list('includeLeft=true', setup)).names).toEqual([])
    expect((await list('q=sam&includeLeft=true', setup)).body).toMatchObject({ items: [{ name: 'Sam Köhler', hasLeft: true, consent: null }], counts: { all: 0 } })
  })

  it('shows who left but still has access, so nobody forgets to take it away', async () => {
    const account = id(900)
    const setup = { people: [person(1, 'Sam Köhler', { status: 'left', profile_id: account })], service: { team_memberships: [teamRole(1, account, 'player')], profiles: [{ id: account, display_name: 'Sam K.' }] } }

    expect((await list('', setup)).body).toMatchObject({ items: [], counts: { all: 0, consentOpen: 0, withAccess: 1 } })
    expect((await list('filter=with_access', setup)).body.items).toMatchObject([{ name: 'Sam Köhler', hasLeft: true, hasAccess: true, consent: null }])
  })

  it('pages through more than 1000 people', async () => {
    const people = Array.from({ length: 1005 }, (_, n) => person(n + 1, `Kim P${String(n).padStart(4, '0')}`))
    const first = await list('', { people })
    const last = await list('offset=1000', { people })

    expect([first.names.length, first.body.hasMore, first.body.counts.all, first.body.counts.consentOpen]).toEqual([50, true, 1005, 1005])
    expect([last.names.length, last.body.hasMore]).toEqual([5, false])
  })

  it('answers a failed consent lookup with an error instead of wrong states', async () => {
    expect((await list('', { people: [person(1, 'Juna Becker')], failing: 'consent_records' })).response.statusCode).toBe(500)
  })

  it('keeps an account whose roles have all expired in the list, but not as access', async () => {
    const account = id(900)
    const expired = { ...teamRole(1, account, 'contributor'), expires_at: '2026-01-01T00:00:00Z' }
    const service = { team_memberships: [expired], profiles: [{ id: account, display_name: 'Pat Helfer' }] }

    const { body } = await list('', { service })
    expect(body.items).toMatchObject([{ accountId: account, name: 'Pat Helfer', hasAccess: false, accessExpired: true, roles: [] }])
    expect(body.counts.withAccess).toBe(0)
    expect((await list('', { service: { ...service, team_memberships: [expired, teamRole(2, account, 'player')] } })).body.items).toMatchObject([{ hasAccess: true, accessExpired: false, roles: [{ role: 'player' }] }])
  })

  describe('open invitations', () => {
    const invitation = (n: number, over: Row = {}): Row => ({
      id: id(n + 800), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, email: `gast${n}@example.org`, role: 'player', invited_by: USER_ID, expires_at: '2099-01-01T00:00:00+00:00', accepted_at: null, revoked_at: null,
      last_sent_at: '2026-01-01T00:00:00+00:00', send_count: 1, created_at: '2026-01-01T00:00:00+00:00', directory_person_id: null, ...over,
    })
    const invited = (body: { items: Row[] }) => body.items.filter((item) => item.invited).map((item) => item.name)
    const loose = (body: unknown) => (body as { looseInvitations: Row[] }).looseInvitations.map((row) => row.email)
    const people = [person(1, 'Juna Becker'), person(2, 'Alex Zimmer')]

    it('marks invited people and lists invitations that belong to nobody', async () => {
      const invitations = [invitation(1, { directory_person_id: id(1) }), invitation(2, { directory_person_id: id(2), expires_at: '2026-01-02T00:00:00+00:00' }), invitation(3), invitation(4, { accepted_at: '2026-01-02T00:00:00+00:00' })]
      const { body } = await list('', { people, service: { invitations } })

      expect(invited(body)).toEqual(['Juna Becker'])
      expect(loose(body)).toEqual(['gast3@example.org'])
      expect((body as unknown as { looseInvitations: Row[] }).looseInvitations).toMatchObject([{ personLeft: false }])
    })

    it('still lists the invitation of someone who left in the meantime', async () => {
      const left = person(1, 'Mia Weg', { status: 'left' })
      const { body } = await list('', { people: [left], service: { directory_people: [left], invitations: [invitation(1, { directory_person_id: id(1) })] } })
      expect((body as unknown as { looseInvitations: Row[] }).looseInvitations).toMatchObject([{ email: 'gast1@example.org', personLeft: true }])
    })

    // Wer ausgetreten ist und der Gruppe nicht mehr zugeordnet, den zeigt RLS der Mannschaftsleitung nicht.
    it('knows that someone left although the person asking cannot read them', async () => {
      const left = person(1, 'Mia Weg', { status: 'left', department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM })
      const { body } = await list('', { people: [], service: { directory_people: [left], invitations: [invitation(1, { directory_person_id: id(1) })] }, rolesAt: coach })
      expect((body as unknown as { looseInvitations: Row[] }).looseInvitations).toMatchObject([{ personLeft: true }])
    })

    it('shows a person invited into the chosen group although they belong to another one', async () => {
      const elsewhere = [person(1, 'Juna Becker', { department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM }), person(2, 'Alex Zimmer', { department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM })]
      const { body, names } = await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, { people: elsewhere, service: { invitations: [invitation(1, { directory_person_id: id(1) })] } })
      expect([names, invited(body), loose(body)]).toEqual([['Juna Becker'], ['Juna Becker'], []])
    })

    it('shows them only where the person asking can invite, and only for the chosen group', async () => {
      const invitations = [invitation(1), invitation(2, { department_id: OTHER_DEPARTMENT, team_id: OTHER_TEAM }), invitation(3, { directory_person_id: id(1), department_id: null, team_id: null })]

      expect(loose((await list(`departmentId=${DEPARTMENT_ID}`, { people, service: { invitations } })).body)).toEqual(['gast1@example.org'])
      const { body, response } = await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, { people, service: { invitations }, rolesAt: coach })
      expect([loose(body), invited(body)]).toEqual([['gast1@example.org'], []])
      expect(response.body).not.toContain('gast2')
    })
  })
})

describe('GET /v1/organizations/:id/group-sizes', () => {
  const sizes = async (setup: Setup) => {
    const response = await call('group-sizes', setup)
    expect(response.statusCode).toBe(200)
    expect(response.headers['cache-control']).toBe('private, no-store')
    return (response.json() as { sizes: { scopeId: string; people: number }[] }).sizes.map(({ scopeId, people }) => [scopeId, people])
  }
  const setup: Setup = {
    people: [person(1, 'Juna Becker'), person(2, 'Alex Zimmer', { team_id: null }), person(3, 'Mia Weg', { status: 'left' }), person(4, 'Kim Ritter', { department_id: null, team_id: null }), person(5, 'Toni Vogel', { department_id: OTHER_DEPARTMENT, team_id: null, profile_id: id(20) })],
    service: { team_memberships: [teamRole(1, id(20), 'player'), teamRole(2, id(21), 'player')], profiles: [{ id: id(21), display_name: 'Pat Helfer' }] },
  }

  it('counts the same people as the list of each group', async () => {
    const counted = await sizes(setup)
    expect(counted).toEqual([[ORGANIZATION_ID, 5], [DEPARTMENT_ID, 4], [OTHER_DEPARTMENT, 1], [TEAM_ID, 3], [OTHER_TEAM, 0]])
    expect((await list(`departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}`, setup)).body.counts.all).toBe(3)
    expect((await list(`departmentId=${DEPARTMENT_ID}`, setup)).body.counts.all).toBe(4)
    expect((await list('', setup)).body.counts.all).toBe(5)
  })

  it('leaves out groups whose people the person asking may not see', async () => {
    // Verein und Abteilung enthalten die Mannschaft; ihre Listen darf eine Trainerin oeffnen, andere Gruppen nicht.
    expect((await sizes({ ...setup, rolesAt: coach })).map(([scopeId]) => scopeId)).toEqual([ORGANIZATION_ID, DEPARTMENT_ID, TEAM_ID])
    expect(await sizes({ ...setup, rolesAt: () => [] })).toEqual([])
  })

  it('needs a signed-in person', async () => {
    expect((await (await startApp({})).inject({ method: 'GET', url: `/v1/organizations/${ORGANIZATION_ID}/group-sizes` })).statusCode).toBe(401)
  })
})
