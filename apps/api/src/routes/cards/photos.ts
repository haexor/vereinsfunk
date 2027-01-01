import { CardPhotoSchema, UuidSchema, type CardContent } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { CARD_PHOTO_BUCKET, MAX_CARD_PHOTOS, deleteCardPhotos, loadCardPhotos, loadPhotoAccess, peopleWithPhotoConsent, readCardImage, type CardPhotoRow } from '../../services/cardPhotos.js'
import type { ApiRouteContext } from '../context.js'
import { createAuditRecorder, loadTeamScope } from '../shared.js'
import { membershipProblem, requireCardAccess } from './shared.js'

/** Liest die Dateien `original` und `cutout`; andere Felder zaehlen nicht. */
async function readPhotoFiles(request: FastifyRequest): Promise<{ original?: Buffer; cutout?: Buffer }> {
  const files: { original?: Buffer; cutout?: Buffer } = {}
  for await (const part of request.parts({ limits: { files: 2 } })) {
    if (part.type !== 'file') continue
    // Auch ein unbekannter Strom muss gelesen werden, sonst blockiert busboy.
    const buffer = await part.toBuffer()
    if (part.fieldname === 'original' || part.fieldname === 'cutout') files[part.fieldname] = buffer
  }
  return files
}

// So lange kann der Upload einer anderen Person noch laufen und ihr Foto auf keiner Karte stehen.
const UPLOAD_MS = 60_000

/** Hoechstens fuenf Fotos je Person: Das aelteste, das keine Karte verwendet, macht Platz. null: noch Platz; 'full': alle in Gebrauch. */
async function photoToReplace(service: SupabaseClient, organizationId: string, personId: string, userId: string, newPhotoId?: string): Promise<CardPhotoRow | null | 'full'> {
  const photos = await loadCardPhotos(service, organizationId, [personId])
  const isNew = (photo: CardPhotoRow) => photo.id === newPhotoId
  if (photos.filter((photo) => !isNew(photo)).length < MAX_CARD_PHOTOS) return null
  // Nur was aelter ist als das neue Foto: Zwei Uploads zugleich loeschen sich sonst gegenseitig.
  const older = photos.some(isNew) ? photos.slice(0, photos.findIndex(isNew)) : photos
  const cards = await service.from('player_cards').select('draft, versions:player_card_versions(content)').eq('organization_id', organizationId).eq('directory_person_id', personId)
  if (cards.error) throw cards.error
  const used = new Set((cards.data as unknown as { draft: CardContent; versions: { content: CardContent }[] }[])
    .flatMap((card) => [card.draft, ...card.versions.map((version) => version.content)]).map((content) => content.photo?.photoId))
  const mayBeUploading = (photo: CardPhotoRow) => photo.created_by !== userId && Date.parse(photo.created_at) >= Date.now() - UPLOAD_MS
  return older.find((photo) => !used.has(photo.id) && !mayBeUploading(photo)) ?? 'full'
}

export function registerCardPhotoRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  app.post('/v1/teams/:teamId/card-photos/:personId', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { teamId, personId } = z.object({ teamId: UuidSchema, personId: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const access = await requireCardAccess(context, request, reply, await loadTeamScope(service, teamId), 'card.manage')
    if (!access) return reply
    const { scope } = access
    const refuse = (status: number, error: string) => reply.code(status).send({ error, correlationId: request.id })
    const hasConsent = async () => (await peopleWithPhotoConsent(service, scope, [personId])).has(personId)

    const problem = await membershipProblem(service, personId, teamId)
    if (problem) return refuse(409, problem)
    if (!(await hasConsent())) return refuse(409, 'consent_missing')

    const files = await readPhotoFiles(request)
    if (!files.original) return refuse(400, 'invalid_request')
    const original = await readCardImage(files.original)
    const cutout = files.cutout ? await readCardImage(files.cutout) : null
    // Beide liegen auf der Karte an derselben Stelle, das geht nur mit gleicher Groesse.
    const isMismatch = files.cutout && (cutout?.width !== original?.width || cutout?.height !== original?.height)
    if (!original || isMismatch) return refuse(422, 'invalid_photo')
    const oldest = await photoToReplace(service, scope.organizationId, personId, request.auth!.userId)
    if (oldest === 'full') return refuse(409, 'photo_limit_reached')

    const photoId = randomUUID()
    const path = (kind: string) => `organizations/${scope.organizationId}/people/${personId}/${photoId}-${kind}.webp`
    const row = { id: photoId, original_path: path('original'), cutout_path: cutout ? path('cutout') : null }
    // Zuerst die Zeile: Sie prueft den Speicher des Vereins und haelt die Pfade fest, falls danach etwas ausfaellt.
    const added = await service.rpc('add_card_photo', {
      photo_id: photoId, target_organization: scope.organizationId, target_person: personId, original_path: row.original_path, cutout_path: row.cutout_path,
      width: original.width, height: original.height, size_bytes: original.data.length + (cutout?.data.length ?? 0), created_by: request.auth!.userId, replaced_photo: oldest?.id ?? null,
    })
    if (added.error?.message.startsWith('storage_limit_reached')) return refuse(409, 'storage_limit_reached')
    if (added.error) throw added.error
    try {
      for (const [target, image] of [[row.original_path, original], [row.cutout_path, cutout]] as const) {
        if (!target || !image) continue
        const upload = await service.storage.from(CARD_PHOTO_BUCKET).upload(target, image.data, { contentType: 'image/webp' })
        if (upload.error) throw upload.error
      }
    } catch (error) {
      await deleteCardPhotos(service, [row]).catch((cleanup: unknown) => request.log.error({ err: cleanup, photoId }, 'card photo cleanup failed'))
      throw error
    }
    // Bei einem Widerruf waehrend des Hochladens fehlt die Zeile oder die Einwilligung; die Dateien liegen dann trotzdem da.
    const isStored = (await loadCardPhotos(service, scope.organizationId, [personId])).some((photo) => photo.id === photoId)
    if (!isStored || !(await hasConsent())) {
      await deleteCardPhotos(service, [row])
      return refuse(409, 'consent_missing')
    }
    // Erst jetzt ist das neue Foto sicher da. Scheitert das Aufraeumen, gibt es eben ein Foto mehr.
    try {
      const replaced = await photoToReplace(service, scope.organizationId, personId, request.auth!.userId, photoId)
      if (replaced && replaced !== 'full') await deleteCardPhotos(service, [replaced])
    } catch (error) {
      request.log.error({ err: error, photoId }, 'no room made after a card photo upload')
    }
    await recordAuditEvent(request, { organizationId: scope.organizationId, action: 'card_photo.uploaded', entityType: 'card_photos', entityId: photoId, metadata: { personId } })
    const photo = (await loadPhotoAccess(service, scope, [personId])).photosOf(personId).find((entry) => entry.id === photoId)
    return reply.code(201).send(CardPhotoSchema.parse(photo))
  })
}
