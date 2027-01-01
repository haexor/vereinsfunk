import type { Role } from '@vereinsfunk/authorization'
import { randomUUID } from 'node:crypto'
import type { RoleProvider } from '../auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, signAccessToken, startApp } from '../testSupport.js'
import { memoryDatabase, type MemoryTables } from './memoryDatabase.js'

const id = (group: number, n: number) => `12000000-${group}000-4000-8000-00000000000${n}`
/** Mia gehoert zur Mannschaft, Noah ist ausgetreten, Ole spielt in einer anderen Mannschaft. */
export const MIA = id(1, 1)
export const NOAH = id(1, 2)
export const OLE = id(1, 3)
export const MIA_CARD = id(2, 1)
export const NOAH_CARD = id(2, 2)
export const MIA_UNSAVED_CARD = id(2, 3)
export const VERSION_1 = id(3, 1)
export const VERSION_2 = id(3, 2)
export const MIA_PHOTO = id(4, 1)
export const OLE_PHOTO = id(4, 3)
export const OTHER_TEAM_ID = id(5, 1)

const NOW = '2026-12-31T10:00:00+00:00'
export const content = (over: Record<string, unknown> = {}) => ({
  name: 'Mia Keller', photo: null, frameId: null, position: 'ST', attributes: [80, 81, 70, 75, 40, 60], rating: { value: 76, manual: false }, ...over,
})
export const withPhoto = (photoId = MIA_PHOTO, useCutout = false) => content({ photo: { photoId, useCutout, x: 0, y: 0, scale: 1 } })

export const consent = (personId: string, over: Record<string, unknown> = {}) => ({
  id: randomUUID(), organization_id: ORGANIZATION_ID, directory_person_id: personId, scope: '', origin: 'paper', source_id: null, signed_at: '2026-01-01', signer_name: null,
  scope_structured: { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: true, departmentIds: null },
  signer_role: 'guardian', guardian_confirmed: true, valid_from: '2026-01-01T00:00:00Z', valid_until: null, revoked_at: null, revoked_by: null, revocation_reason: null,
  superseded_by: null, pseudonymous_subject_ref: null, created_at: NOW, ...over,
})
export const photo = (photoId: string, personId: string, over: Record<string, unknown> = {}) => ({
  id: photoId, organization_id: ORGANIZATION_ID, directory_person_id: personId, original_path: `${photoId}.webp`, cutout_path: `${photoId}-cutout.webp`, width: 800, height: 1000, created_at: NOW, created_by: null, ...over,
})
const card = (cardId: string, personId: string, over: Record<string, unknown> = {}) => ({
  id: cardId, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, directory_person_id: personId, card_type: 'player',
  draft: content(), draft_revision: 4, created_at: NOW, updated_at: NOW, ...over,
})
const version = (versionId: string, cardId: string, number: number, value: unknown) => ({ id: versionId, organization_id: ORGANIZATION_ID, card_id: cardId, number, content: value, created_at: NOW })

const tables = (): MemoryTables => ({
  teams: [TEAM_ID, OTHER_TEAM_ID].map((teamId) => ({ id: teamId, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID })),
  directory_people: [
    { id: MIA, organization_id: ORGANIZATION_ID, first_name: 'Mia', last_name: 'Keller', status: 'active', is_minor: true },
    { id: NOAH, organization_id: ORGANIZATION_ID, first_name: 'Noah', last_name: 'Wolf', status: 'left', is_minor: false },
    { id: OLE, organization_id: ORGANIZATION_ID, first_name: 'Ole', last_name: 'Berg', status: 'active', is_minor: false },
  ],
  directory_person_assignments: [[MIA, TEAM_ID], [NOAH, TEAM_ID], [OLE, OTHER_TEAM_ID]].map(([personId, teamId]) => ({ id: randomUUID(), organization_id: ORGANIZATION_ID, person_id: personId, department_id: DEPARTMENT_ID, team_id: teamId })),
  consent_records: [consent(MIA), consent(OLE)],
  player_cards: [
    card(MIA_CARD, MIA, { draft: { ...withPhoto(), name: 'Mia Entwurf' } }),
    card(NOAH_CARD, NOAH),
    card(MIA_UNSAVED_CARD, MIA, { card_type: 'jubilee', created_at: '2026-12-30T10:00:00+00:00' }),
  ],
  player_card_versions: [version(VERSION_1, MIA_CARD, 1, content()), version(VERSION_2, MIA_CARD, 2, withPhoto(MIA_PHOTO, true)), version(id(3, 3), NOAH_CARD, 1, content())],
  card_photos: [photo(MIA_PHOTO, MIA), photo(OLE_PHOTO, OLE)],
  audit_events: [],
})

export async function startCards(options: { roles?: Role[]; change?: (tables: MemoryTables) => void; beforeWrite?: (table: string, tables: MemoryTables) => void; isStorageFull?: boolean; app?: Parameters<typeof startApp>[0] } = {}) {
  const given = tables()
  options.change?.(given)
  const defaults = () => ({ id: randomUUID(), created_at: NOW, updated_at: NOW })
  const database = memoryDatabase(given, {
    defaults: {
      consent_records: () => ({ revoked_at: null, revoked_by: null, revocation_reason: null, superseded_by: null, source_id: null, created_at: NOW }),
      player_cards: () => ({ ...defaults(), draft_revision: 1 }), player_card_versions: defaults, card_photos: defaults,
    },
    unique: { player_cards: ['id'], player_card_versions: ['card_id', 'number'] },
    beforeWrite: (table) => options.beforeWrite?.(table, given),
    functions: {
      add_card_photo: async (client, { photo_id: photoId, target_organization: organizationId, target_person: personId, ...row }) => options.isStorageFull
        ? { data: null, error: { code: 'P0001', message: 'storage_limit_reached: organization/100/100' } }
        : client.from('card_photos').insert({ ...row, id: photoId, organization_id: organizationId, directory_person_id: personId, created_at: new Date().toISOString() }),
    },
  })
  for (const row of given.card_photos!) for (const path of [row.original_path, row.cutout_path]) if (path) database.files.set(`card-photos/${path as string}`, Buffer.from('x'))
  // Rechte nur an dieser einen Mannschaft.
  const roleProvider: RoleProvider = { async rolesForScope(_auth, scope) { return scope.teamId === TEAM_ID ? options.roles ?? ['team_manager'] : [] } }
  const app = await startApp({ roleProvider, supabaseClients: { forUser: () => database.client, forService: () => database.client }, ...options.app })
  const authorization = `Bearer ${await signAccessToken(USER_ID)}`
  const call = async (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown> | FormData) => {
    const form = payload instanceof FormData ? new Response(payload) : null
    const response = await app.inject({
      method, url, headers: { authorization, ...(form ? { 'content-type': form.headers.get('content-type')! } : {}) },
      ...(form ? { payload: Buffer.from(await form.arrayBuffer()) } : payload ? { payload: payload as Record<string, unknown> } : {}),
    })
    return { statusCode: response.statusCode, body: response.body ? response.json() : null }
  }
  return { ...database, call, audit: () => database.tables.audit_events!.map((row) => row.action) }
}
