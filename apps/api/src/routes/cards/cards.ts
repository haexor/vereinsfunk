import {
  CardSchema, CardTypeSchema, CardVersionSchema, SaveCardDraftRequestSchema, SaveCardVersionRequestSchema, SavedCardDraftSchema, TeamCardsSchema, UuidSchema,
  parseCardContent, type CardContent, type CardType,
} from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { loadCardPhotos, loadPhotoAccess } from '../../services/cardPhotos.js'
import type { ApiRouteContext } from '../context.js'
import { createAuditRecorder, loadTeamScope } from '../shared.js'
import { membershipProblem, requireCardAccess, type TeamScope } from './shared.js'

const VERSION_COLUMNS = 'id, number, content, created_at'
const CARD_COLUMNS = `id, organization_id, department_id, team_id, directory_person_id, card_type, draft, draft_revision, updated_at, versions:player_card_versions(${VERSION_COLUMNS})`

interface VersionRow { id: string; number: number; content: CardContent; created_at: string }
interface CardRow {
  id: string; organization_id: string; department_id: string; team_id: string; directory_person_id: string
  card_type: CardType; draft: CardContent; draft_revision: number; updated_at: string; versions: VersionRow[]
}
type PhotoAccess = Awaited<ReturnType<typeof loadPhotoAccess>>

const scopeOfCard = (row: CardRow): TeamScope => ({ organizationId: row.organization_id, departmentId: row.department_id, teamId: row.team_id })

const toVersion = (row: VersionRow, personId: string, photos: PhotoAccess, canManage: boolean) =>
  ({ ...photos.withPhoto(personId, row.content, canManage), id: row.id, number: row.number, createdAt: row.created_at })

const toCard = (row: CardRow, photos: PhotoAccess, canManage: boolean) => ({
  id: row.id,
  personId: row.directory_person_id,
  type: row.card_type,
  draft: canManage ? { ...photos.withPhoto(row.directory_person_id, row.draft, canManage), revision: row.draft_revision, updatedAt: row.updated_at } : null,
  versions: row.versions.map((version) => toVersion(version, row.directory_person_id, photos, canManage)),
})

async function loadCard(service: SupabaseClient, cardId: string, versionLimit = 1000): Promise<CardRow | null> {
  const card = await service.from('player_cards').select(CARD_COLUMNS).eq('id', cardId)
    .order('number', { referencedTable: 'versions', ascending: false }).limit(versionLimit, { referencedTable: 'versions' }).maybeSingle()
  if (card.error) throw card.error
  return card.data as unknown as CardRow | null
}

/** Personen der Mannschaft, die nicht ausgetreten sind. */
async function loadTeamPeople(service: SupabaseClient, scope: TeamScope): Promise<{ id: string; first_name: string; last_name: string }[]> {
  const assignments = await service.from('directory_person_assignments').select('person_id').eq('organization_id', scope.organizationId).eq('team_id', scope.teamId)
  if (assignments.error) throw assignments.error
  const people = await service.from('directory_people').select('id, first_name, last_name, status').eq('organization_id', scope.organizationId)
    .in('id', assignments.data.map((row) => row.person_id as string)).order('last_name').order('first_name')
  if (people.error) throw people.error
  return (people.data as { id: string; first_name: string; last_name: string; status: string }[]).filter((person) => person.status !== 'left')
}

/** Ein Entwurf darf nur ein Foto derselben Person und einen Rahmen desselben Vereins verwenden. */
async function missingReference(service: SupabaseClient, scope: TeamScope, personId: string, content: CardContent): Promise<'photo_not_found' | 'frame_not_found' | null> {
  if (content.photo && !(await loadCardPhotos(service, scope.organizationId, [personId])).some((photo) => photo.id === content.photo!.photoId)) return 'photo_not_found'
  if (content.frameId) {
    const frame = await service.from('card_frames').select('id').eq('organization_id', scope.organizationId).eq('id', content.frameId).maybeSingle()
    if (frame.error) throw frame.error
    if (!frame.data) return 'frame_not_found'
  }
  return null
}

/** Dieselbe Speicherung noch einmal: Die erste kam an, ihre Antwort aber nicht. */
async function findRepeatedSave(service: SupabaseClient, card: { teamId: string; personId: string; type: CardType }, revision: number, draft: { draft: CardContent; updated_by: string }) {
  const stored = await service.from('player_cards').select('id, draft, draft_revision, updated_at, updated_by')
    .eq('team_id', card.teamId).eq('directory_person_id', card.personId).eq('card_type', card.type).eq('draft_revision', revision).maybeSingle()
  if (stored.error) throw stored.error
  return stored.data && stored.data.updated_by === draft.updated_by && isDeepStrictEqual(stored.data.draft, draft.draft) ? stored.data : null
}

/** specs/012-card-creator: Entwuerfe und Versionen der Sammelkarten. An die Tabellen kommt nur der Service-Client. */
export function registerCardRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)
  const conflict = (request: FastifyRequest, reply: FastifyReply, error: string) => reply.code(409).send({ error, correlationId: request.id })

  app.get('/v1/teams/:teamId/cards', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { teamId } = z.object({ teamId: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const access = await requireCardAccess(context, request, reply, await loadTeamScope(service, teamId), 'card.view')
    if (!access) return reply
    const { scope, canManage } = access
    const [people, cards] = await Promise.all([
      loadTeamPeople(service, scope),
      service.from('player_cards').select(CARD_COLUMNS).eq('organization_id', scope.organizationId).eq('team_id', teamId).order('created_at')
        .order('number', { referencedTable: 'versions', ascending: false }).limit(1, { referencedTable: 'versions' }),
    ])
    if (cards.error) throw cards.error
    const rows = (cards.data as unknown as CardRow[]).filter((row) => canManage || row.versions.length > 0)
    const shown = canManage ? people : people.filter((person) => rows.some((row) => row.directory_person_id === person.id))
    const photos = await loadPhotoAccess(service, scope, shown.map((person) => person.id))
    return TeamCardsSchema.parse({
      canManage,
      people: shown.map((person) => ({
        personId: person.id, firstName: person.first_name, lastName: person.last_name,
        photoAllowed: canManage ? photos.allowed.has(person.id) : null,
        photos: canManage ? photos.photosOf(person.id) : [],
        cards: rows.filter((row) => row.directory_person_id === person.id).map((row) => toCard(row, photos, canManage)),
      })),
    })
  })

  app.put('/v1/teams/:teamId/cards/:personId/:type', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { teamId, personId, type } = z.object({ teamId: UuidSchema, personId: UuidSchema, type: CardTypeSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const access = await requireCardAccess(context, request, reply, await loadTeamScope(service, teamId), 'card.manage')
    if (!access) return reply
    const input = SaveCardDraftRequestSchema.parse(request.body)
    const content = parseCardContent(type, input.content)
    const { scope } = access
    const problem = await membershipProblem(service, personId, teamId)
    if (problem) return conflict(request, reply, problem)
    const missing = await missingReference(service, scope, personId, content)
    if (missing) return reply.code(422).send({ error: missing, correlationId: request.id })

    const draft = { draft: content, updated_by: request.auth!.userId }
    // Die Revision in der Bedingung entscheidet zwischen zwei gleichzeitigen Speicherungen.
    const saved = input.expectedRevision === null
      ? await service.from('player_cards').insert({
          ...draft, organization_id: scope.organizationId, department_id: scope.departmentId, team_id: teamId, directory_person_id: personId, card_type: type,
        }).select('id, draft_revision, updated_at').maybeSingle()
      : await service.from('player_cards').update({ ...draft, draft_revision: input.expectedRevision + 1 })
          .eq('team_id', teamId).eq('directory_person_id', personId).eq('card_type', type).eq('draft_revision', input.expectedRevision)
          .select('id, draft_revision, updated_at').maybeSingle()
    if (saved.error && saved.error.code !== '23505') throw saved.error
    if (!saved.data) {
      const repeated = await findRepeatedSave(service, { teamId, personId, type }, (input.expectedRevision ?? 0) + 1, draft)
      if (!repeated) return conflict(request, reply, 'draft_conflict')
      return SavedCardDraftSchema.parse({ cardId: repeated.id, revision: repeated.draft_revision, updatedAt: repeated.updated_at })
    }
    if (input.source === 'studio_import') {
      await recordAuditEvent(request, { organizationId: scope.organizationId, action: 'card.imported', entityType: 'player_cards', entityId: saved.data.id as string })
    }
    return reply.code(input.expectedRevision === null ? 201 : 200)
      .send(SavedCardDraftSchema.parse({ cardId: saved.data.id, revision: saved.data.draft_revision, updatedAt: saved.data.updated_at }))
  })

  app.get('/v1/cards/:cardId', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { cardId } = z.object({ cardId: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const card = await loadCard(service, cardId)
    const access = await requireCardAccess(context, request, reply, card && scopeOfCard(card), 'card.view')
    if (!access || !card) return reply
    const { scope, canManage } = access
    if (!canManage && (card.versions.length === 0 || (await membershipProblem(service, card.directory_person_id, card.team_id))))
      return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const photos = await loadPhotoAccess(service, scope, [card.directory_person_id])
    return CardSchema.parse(toCard(canManage ? card : { ...card, versions: card.versions.slice(0, 1) }, photos, canManage))
  })

  app.post('/v1/cards/:cardId/versions', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { cardId } = z.object({ cardId: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const card = await loadCard(service, cardId, 1)
    const access = await requireCardAccess(context, request, reply, card && scopeOfCard(card), 'card.manage')
    if (!access || !card) return reply
    const { expectedRevision } = SaveCardVersionRequestSchema.parse(request.body)
    const problem = await membershipProblem(service, card.directory_person_id, card.team_id)
    if (problem) return conflict(request, reply, problem)
    // Gespeichert wird nur, was die Person vor sich hatte.
    if (card.draft_revision !== expectedRevision) return conflict(request, reply, 'draft_conflict')
    const { scope } = access
    const photos = await loadPhotoAccess(service, scope, [card.directory_person_id])
    const version = await service.from('player_card_versions').insert({
      organization_id: scope.organizationId, card_id: cardId, number: (card.versions[0]?.number ?? 0) + 1,
      content: photos.withPhoto(card.directory_person_id, card.draft, true).content, created_by: request.auth!.userId,
    }).select(VERSION_COLUMNS).single()
    if (version.error) {
      if (version.error.code === '23505') return conflict(request, reply, 'draft_conflict')
      throw version.error
    }
    const row = version.data as VersionRow
    await recordAuditEvent(request, {
      organizationId: scope.organizationId, action: 'card.version_saved', entityType: 'player_card_versions', entityId: row.id, metadata: { cardId, number: row.number },
    })
    return reply.code(201).send(CardVersionSchema.parse(toVersion(row, card.directory_person_id, photos, true)))
  })

  app.delete('/v1/card-versions/:versionId', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { versionId } = z.object({ versionId: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const version = await service.from('player_card_versions').select('id, card_id, number').eq('id', versionId).maybeSingle()
    if (version.error) throw version.error
    const card = version.data && (await loadCard(service, version.data.card_id as string, 1))
    const access = await requireCardAccess(context, request, reply, card && scopeOfCard(card), 'card.manage')
    if (!access || !version.data) return reply
    const deleted = await service.from('player_card_versions').delete().eq('organization_id', access.scope.organizationId).eq('id', versionId)
    if (deleted.error) throw deleted.error
    await recordAuditEvent(request, {
      organizationId: access.scope.organizationId, action: 'card.version_deleted', entityType: 'player_card_versions', entityId: versionId,
      metadata: { cardId: version.data.card_id, number: version.data.number },
    })
    return reply.code(204).send()
  })
}
