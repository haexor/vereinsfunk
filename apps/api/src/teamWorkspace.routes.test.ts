import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import type { RoleProvider } from './auth.js'
import { chain, DEPARTMENT_ID, ORGANIZATION_ID, signAccessToken, startApp, TEAM_ID, USER_ID } from './testSupport.js'

// Eine Mannschaft als Arbeitsbereich: Wer nur dort eine Rolle hat, arbeitet mit den Spielen, Medien
// und Einwilligungen der eigenen Mannschaft und bekommt aus der Abteilung nichts zu sehen.

const OTHER_TEAM_ID = '10000000-1200-4000-8000-000000000002'
const OTHER_DEPARTMENT_ID = '10000000-1100-4000-8000-000000000002'
const ASSET_ID = '3f000000-0000-4000-8000-000000000006'
const SECOND_ASSET_ID = '3f000000-0000-4000-8000-000000000007'
const PRESET_ID = '47100000-0000-4000-8000-000000000001'
const FIXTURE_ID = '3f000000-6000-4000-8000-000000000001'

const teamManagerRoleProvider: RoleProvider = { async rolesForScope(_auth, scope) { return scope.teamId === TEAM_ID ? ['team_manager'] : [] } }
const teamIds = { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID }

type Filter = [table: string, column: string, value: unknown]

// Wie chain(), merkt sich aber die eq()-Filter: der Bereich steckt nur dort.
function recording(table: string, data: unknown, filters: Filter[]) {
  const builder = chain({ data, error: null })
  builder.eq = (column: string, value: unknown) => { filters.push([table, column, value]); return builder }
  builder.like = () => builder
  return builder
}

function fake(tables: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const filters: Filter[] = []
  const client = {
    from: (table: string) => {
      if (table in tables) return recording(table, tables[table], filters)
      throw new Error(`unexpected table in test fake: ${table}`)
    },
    ...extra,
  } as unknown as SupabaseClient
  return { client, filters }
}

const teamRow = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'U13' }
const departmentRow = { organization_id: ORGANIZATION_ID, name: 'Fussball' }

async function send(clients: { user: SupabaseClient; service: SupabaseClient }, request: { method: 'GET' | 'POST'; url: string; payload?: Record<string, unknown> }, uploads?: { complete: (input: unknown) => Promise<{ accepted: true }> }) {
  const supabaseClients: SupabaseClientFactory = { forUser: () => clients.user, forService: () => clients.service }
  const app = await startApp({
    roleProvider: teamManagerRoleProvider, supabaseClients,
    ...(uploads ? { uploads: { create: async () => { throw new Error('create should not be reached') }, ...uploads } } : {}),
  })
  return app.inject({ ...request, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}

describe('content suggestions of a team', () => {
  const upcoming = { id: FIXTURE_ID, opponent_name: 'TSV Sued', kickoff_at: new Date(Date.now() + 86_400_000).toISOString(), source_updated_at: null, announcement_dismissed_at: null }
  // Der Fake trennt anstehende und gespielte Spiele nicht; ein spaeterer Beitrag deckt beide ab.
  const post = { fixture_id: FIXTURE_ID, club_event_id: null, created_at: new Date(Date.now() + 172_800_000).toISOString() }

  async function suggestions(options: { team?: unknown; posted?: boolean; url?: string } = {}) {
    const user = fake({ teams: options.team === undefined ? { organization_id: ORGANIZATION_ID } : options.team, departments: { organization_id: ORGANIZATION_ID }, fixtures: [upcoming], club_events: [] })
    const service = fake({ submissions: options.posted ? [post] : [], composition_sessions: [] })
    const response = await send({ user: user.client, service: service.client }, { method: 'GET', url: options.url ?? `/v1/departments/${DEPARTMENT_ID}/content-suggestions?teamId=${TEAM_ID}` })
    return { response, filters: user.filters }
  }

  it('reads only fixtures and events of the team', async () => {
    const { response, filters } = await suggestions()
    expect(response.statusCode).toBe(200)
    expect(response.json().suggestions[0]).toMatchObject({ kind: 'fixture_announcement', fixtureId: FIXTURE_ID })
    expect(filters.filter(([table, column]) => table !== 'teams' && column.endsWith('_id'))).toEqual([
      ['fixtures', 'team_id', TEAM_ID], ['fixtures', 'team_id', TEAM_ID], ['club_events', 'team_id', TEAM_ID],
    ])
    expect(filters).toContainEqual(['teams', 'department_id', DEPARTMENT_ID])
  })

  it('knows a post of the department that the team cannot see', async () => {
    expect((await suggestions({ posted: true })).response.json().suggestions).toEqual([])
  })

  it('refuses the department, another team and an unknown team', async () => {
    expect((await suggestions({ url: `/v1/departments/${DEPARTMENT_ID}/content-suggestions` })).response.statusCode).toBe(403)
    expect((await suggestions({ url: `/v1/departments/${DEPARTMENT_ID}/content-suggestions?teamId=${OTHER_TEAM_ID}` })).response.statusCode).toBe(403)
    expect((await suggestions({ team: null })).response.statusCode).toBe(404)
  })
})

describe('dismissing a suggestion as a team role', () => {
  it.each([
    ['fixtures', 'dismiss-announcement'], ['fixtures', 'dismiss-result'], ['club-events', 'dismiss-invitation'],
  ])('refuses %s/%s of another team and of the whole department', async (resource, action) => {
    for (const teamId of [OTHER_TEAM_ID, null]) {
      const row = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: teamId }
      const response = await send({ user: fake({ fixtures: row, club_events: row }).client, service: fake({}).client }, { method: 'POST', url: `/v1/${resource}/${FIXTURE_ID}/${action}` })
      expect(response.statusCode).toBe(403)
    }
  })
})

describe('media of a team', () => {
  const upload = { ...teamIds, filename: 'foto.jpg', mimeType: 'image/jpeg', byteSize: 1000 }

  async function startUpload(payload: Record<string, unknown>, team: unknown = teamRow) {
    const calls: Record<string, unknown>[] = []
    const service = fake({ teams: team, departments: departmentRow }, {
      rpc: async (name: string, params: Record<string, unknown>) => { calls.push({ name, ...params }); return { data: null, error: null } },
      storage: { from: () => ({ createSignedUploadUrl: async () => ({ data: { signedUrl: 'https://storage.example.local/upload', token: 'token', path: 'pfad' }, error: null }) }) },
    })
    const response = await send({ user: fake({}).client, service: service.client }, { method: 'POST', url: '/v1/media/uploads', payload })
    return { response, reserved: calls.find((call) => call.name === 'reserve_storage_upload') }
  }

  it('reserves an upload for the team', async () => {
    const { response, reserved } = await startUpload(upload)
    expect(response.statusCode).toBe(201)
    expect(reserved).toMatchObject({ target_department: DEPARTMENT_ID, target_team: TEAM_ID, target_created_by: USER_ID })
  })

  it('refuses an upload for the department, another team and a team outside the named department', async () => {
    const results = [
      await startUpload({ ...upload, teamId: null }),
      await startUpload({ ...upload, teamId: OTHER_TEAM_ID }),
      await startUpload({ ...upload, departmentId: OTHER_DEPARTMENT_ID }),
    ]
    expect(results.map(({ response }) => response.statusCode)).toEqual([403, 403, 404])
    expect(results.map(({ reserved }) => reserved)).toEqual([undefined, undefined, undefined])
  })

  it('completes only uploads of the own team', async () => {
    const complete = async (teamId: string | null) => {
      const service = fake({ media_assets: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: teamId } })
      return (await send({ user: fake({}).client, service: service.client }, { method: 'POST', url: `/v1/media/${ASSET_ID}/complete`, payload: { sha256: 'a'.repeat(64) } }, { complete: async () => ({ accepted: true }) })).statusCode
    }
    expect(await complete(TEAM_ID)).toBe(202)
    expect(await complete(OTHER_TEAM_ID)).toBe(403)
    expect(await complete(null)).toBe(403)
  })

  it('lists media through the user client, narrowed to the team', async () => {
    const memberships = { organization_memberships: [], department_memberships: [], team_memberships: [{ id: 'mitglied' }] }
    const user = fake({ ...memberships, media_assets: [] })
    const service = fake({ teams: teamRow, departments: departmentRow })
    const response = await send({ user: user.client, service: service.client }, { method: 'GET', url: `/v1/media-assets?${new URLSearchParams(teamIds)}` })
    expect(response.statusCode).toBe(200)
    expect(user.filters).toContainEqual(['media_assets', 'team_id', TEAM_ID])

    const foreign = fake({ teams: { ...teamRow, organization_id: OTHER_DEPARTMENT_ID } })
    expect((await send({ user: user.client, service: foreign.client }, { method: 'GET', url: `/v1/media-assets?${new URLSearchParams(teamIds)}` })).statusCode).toBe(404)
  })

  it('refuses media the person cannot see for a photo layout', async () => {
    const preset = {
      id: PRESET_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, name: 'U13', is_active: true, kind: 'diagonal_split',
      divider_color: 'primary', divider_width_px: 6, corner_radius_px: null, created_by: USER_ID, created_at: '2026-08-20T10:00:00+00:00', updated_at: '2026-08-20T10:00:00+00:00',
    }
    // Service liest keine media_assets: der Fake wuerfe sonst.
    const response = await send(
      { user: fake({ photo_layout_presets: preset, media_assets: [{ id: ASSET_ID }] }).client, service: fake({ teams: teamRow }).client },
      { method: 'POST', url: '/v1/photo-layout-presets/render', payload: { ...teamIds, presetId: PRESET_ID, mediaAssetIds: [ASSET_ID, SECOND_ASSET_ID] } },
    )
    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ error: 'media_asset_not_found' })
  })
})

describe('consents of a team', () => {
  const list = async (query: Record<string, string>, team: unknown = teamRow) => {
    const service = fake({ teams: team, directory_people: [] })
    const response = await send({ user: fake({}).client, service: service.client }, { method: 'GET', url: `/v1/consents?${new URLSearchParams(query)}` })
    return { statusCode: response.statusCode, filters: service.filters }
  }

  it('reads only the people of the team', async () => {
    const { statusCode, filters } = await list(teamIds)
    expect(statusCode).toBe(200)
    expect(filters).toContainEqual(['directory_people', 'chosen.team_id', TEAM_ID])
  })

  it('refuses the department, another team, a foreign team and a person beside the team', async () => {
    expect((await list({ organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID })).statusCode).toBe(403)
    expect((await list({ ...teamIds, teamId: OTHER_TEAM_ID })).statusCode).toBe(403)
    expect((await list(teamIds, { ...teamRow, department_id: OTHER_DEPARTMENT_ID })).statusCode).toBe(404)
    expect((await list({ ...teamIds, directoryPersonId: ASSET_ID })).statusCode).toBe(400)
  })
})
