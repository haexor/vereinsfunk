import { PublicationSchema, ReschedulePostRequestSchema, SchedulePostRequestSchema, SchedulePublicationRequestSchema, UuidSchema } from '@vereinsfunk/contracts'
import { missedPublicationTime } from '@vereinsfunk/domain'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { executePublication, loadPublicationTarget, type PublicationTarget } from '../services/publicationExecution.js'
import { isPublishingAvailable, isScheduledPublishingAvailable } from '../services/publishingAvailability.js'
import { toPermissionScope } from '../services/scopeAuthorization.js'
import type { ApiRouteContext } from './context.js'
import { createExternalActionAuditRecorder } from './shared.js'

/** Absagen der Einplanungs-RPCs als Antwort; alles andere ist ein echter Fehler. */
function sendSchedulingError(request: FastifyRequest, reply: FastifyReply, error: { message: string }) {
  if (error.message.includes('insufficient_permission')) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
  if (error.message.includes('not_found')) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  if (error.message.includes('invalid_status')) return reply.code(409).send({ error: 'invalid_status', correlationId: request.id })
  // 2026101910: nur die aktuelle Version mit nicht invalidierter Freigabe ist einplanbar.
  if (error.message.includes('version_not_current')) return reply.code(409).send({ error: 'version_not_current', correlationId: request.id })
  if (error.message.includes('approval_invalidated')) return reply.code(409).send({ error: 'approval_invalidated', correlationId: request.id })
  if (error.message.includes('channel_not_allowed')) return reply.code(422).send({ error: 'channel_not_allowed', correlationId: request.id })
  // Plan 039: ein Blog-Kanal ist noch kein Veroeffentlichungsziel -- publications_platform_check
  // laesst 'website' bewusst nicht zu, bis das Auslieferungspaket ihn bespielen kann. Ohne
  // diese Zeile meldete genau diese absichtliche Absage einen 500 (Review dieses PRs). Die
  // Constraint bleibt die Sperre; hier wird sie nur uebersetzt, denn schedule_publication ist
  // per grant execute direkt aufrufbar und darf sich nicht auf einen TS-Riegel verlassen.
  if (error.message.includes('publications_platform_check')) return reply.code(422).send({ error: 'channel_not_allowed', correlationId: request.id })
  // Plan 021: beide vor dem bestehenden quota_exceeded-Zweig, weil "content_quota_exceeded"
  // die Teilzeichenkette "quota_exceeded" selbst enthaelt -- in der bisherigen Reihenfolge
  // waere der neue Fehler faelschlich als der alte, vereinsweite channel_quotas-Fehler
  // gemeldet worden.
  if (error.message.includes('content_quota_exceeded')) return reply.code(409).send({ error: 'content_quota_exceeded', detail: error.message, correlationId: request.id })
  if (error.message.includes('content_duration_exceeded')) return reply.code(409).send({ error: 'content_duration_exceeded', detail: error.message, correlationId: request.id })
  if (error.message.includes('quota_exceeded')) return reply.code(409).send({ error: 'quota_exceeded', detail: error.message, correlationId: request.id })
  // Paket 002: schedule_publication wirft 'media_gate_blocked: <blocker>,<blocker>'. Ohne diese
  // Zeile faellt genau der neue Gate-Fehler in throw error -- der Aufrufer bekaeme 500
  // ("interner Fehler") fuer eine fachlich voellig korrekte Absage und erfuehre nicht, welches
  // Medium sie ausgeloest hat (gefunden im Code-Review). Dieselbe Antwortform wie
  // POST /v1/publications/:id/execute, damit die Oberflaeche nur einen Fall kennt.
  if (error.message.includes('media_gate_blocked')) {
    return reply.code(409).send({
      error: 'media_gate_blocked',
      blockers: (error.message.split('media_gate_blocked:')[1] ?? '').split(',').map((entry) => entry.trim()).filter(Boolean),
      correlationId: request.id,
    })
  }
  throw error
}

/** Traegt der Aufruf den gemeinsamen Schluessel von API und Worker? */
function isInternalCaller(authorization: string | undefined, token: string | undefined): boolean {
  if (!token) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${token}`))
}

/**
 * Registriert Planung und Ausfuehrung von Veroeffentlichungen mit Berechtigungs- und Medienpruefung.
 * Die Ausfuehrung beansprucht die Veroeffentlichung atomar per RPC und lehnt deaktivierte Module ab.
 */
export function registerPublishingRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, supabaseClients, environment, createPublisherForConnection, checkRateLimit } = context
  const recordAuditEvent = createExternalActionAuditRecorder(supabaseClients)

  const publishingIsAvailable = () => isPublishingAvailable(environment, () => supabaseClients.forService())

  // Eine Zeit, die schon vorbei ist, waere ein Versehen; ein paar Minuten kostet das Ausfuellen.
  async function acceptsSchedule(request: FastifyRequest, reply: FastifyReply, scheduledFor: string | null): Promise<boolean> {
    const refusal = scheduledFor !== null && Date.parse(scheduledFor) < Date.now() - 5 * 60_000 ? { code: 422, error: 'time_in_past' }
      : !(await isScheduledPublishingAvailable(environment, () => supabaseClients.forService())) ? { code: 503, error: 'publishing_disabled' } : null
    if (refusal) await reply.code(refusal.code).send({ error: refusal.error, correlationId: request.id })
    return refusal === null
  }

  app.post('/v1/post-versions/:id/schedule', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    if (!(await publishingIsAvailable())) return reply.code(503).send({ error: 'publishing_disabled', correlationId: request.id })
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = SchedulePublicationRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const rpc = await client.rpc('schedule_publication', {
      target_post_version_id: params.id, target_social_connection_id: input.socialConnectionId, target_scheduled_for: input.scheduledFor,
    })
    if (rpc.error) return sendSchedulingError(request, reply, rpc.error)
    return reply.code(201).send(
      PublicationSchema.parse({
        id: rpc.data.id, postVersionId: rpc.data.post_version_id, socialConnectionId: rpc.data.social_connection_id,
        platform: rpc.data.platform, status: rpc.data.status, scheduledFor: rpc.data.scheduled_for,
      }),
    )
  })

  // Plan 060: Einplanen, Zeit aendern und Aufheben auf der Beitragsseite, immer fuer alle Kanaele
  // zusammen. Die RPCs pruefen Berechtigung, Freigabe, Kanaele, Medien und Kontingente.
  app.post('/v1/post-versions/:id/schedule-channels', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = SchedulePostRequestSchema.parse(request.body)
    if (!(await acceptsSchedule(request, reply, input.scheduledFor))) return
    const rpc = await supabaseClients.forUser(request.auth!.accessToken).rpc('schedule_post_publications', {
      target_post_version_id: params.id, target_social_connection_ids: input.socialConnectionIds, target_scheduled_for: input.scheduledFor,
    })
    return rpc.error ? sendSchedulingError(request, reply, rpc.error) : reply.code(204).send()
  })

  app.post('/v1/posts/:id/reschedule', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = ReschedulePostRequestSchema.parse(request.body)
    if (!(await acceptsSchedule(request, reply, input.scheduledFor))) return
    const rpc = await supabaseClients.forUser(request.auth!.accessToken).rpc('reschedule_post_publications', { target_post_id: params.id, target_scheduled_for: input.scheduledFor })
    return rpc.error ? sendSchedulingError(request, reply, rpc.error) : reply.code(204).send()
  })

  // Auch bei abgeschaltetem Veroeffentlichen: Anhalten muss immer gehen.
  app.post('/v1/posts/:id/unschedule', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const rpc = await supabaseClients.forUser(request.auth!.accessToken).rpc('cancel_post_publications', { target_post_id: params.id })
    return rpc.error ? sendSchedulingError(request, reply, rpc.error) : reply.code(204).send()
  })

  async function execute(request: FastifyRequest, reply: FastifyReply, target: PublicationTarget, actorUserId: string | null) {
    const { statusCode, body } = await executePublication({
      environment, service: supabaseClients.forService(), createPublisherForConnection,
      recordAudit: (event) => recordAuditEvent(request, actorUserId, event),
      log: request.log, correlationId: request.id,
    }, target)
    return reply.code(statusCode).send(statusCode === 200 ? body : { ...body, correlationId: request.id })
  }

  // Paket 025: fuehrt eine FAELLIGE Veroeffentlichung synchron fuer eine Person aus (Assistent).
  app.post('/v1/publications/:id/execute', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    if (!(await publishingIsAvailable())) return reply.code(503).send({ error: 'publishing_disabled', correlationId: request.id })
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const target = await loadPublicationTarget(supabaseClients.forUser(request.auth!.accessToken), params.id)
    if (!target) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermission(request, reply, 'post.publish', toPermissionScope(target.publication.organization_id, target.post.department_id, null)))) return
    return execute(request, reply, target, request.auth!.userId)
  })

  // Plan 060: dieselbe Ausfuehrung fuer den Worker, der jede Minute faellige Eintraege anstoesst. Er
  // kennt nur die ID. Was keine Zeit hat oder zu lange ueberfaellig ist, erscheint nicht von selbst.
  app.post('/v1/internal/publications/:id/execute', async (request, reply) => {
    if (!isInternalCaller(request.headers.authorization, environment.INTERNAL_API_TOKEN)) return reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
    if (!(await publishingIsAvailable())) return reply.code(503).send({ error: 'publishing_disabled', correlationId: request.id })
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const target = await loadPublicationTarget(supabaseClients.forService(), params.id)
    if (!target) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (missedPublicationTime(target.publication.scheduled_for)) return reply.code(409).send({ error: 'overdue', correlationId: request.id })
    return execute(request, reply, target, null)
  })

  // Kein requireAuth: Meta ruft diese URL serverseitig ab (Plan 006, Abschnitt "Sichere
  // Medienuebergabe"). Nach demselben Muster wie die oeffentlichen Einwilligungs-Token-Seiten aus
  // Paket 015 -- Service Role fuer den Lookup, Hash- statt Rohtoken-Vergleich, keine Unterscheidung
  // zwischen ungueltig/abgelaufen/bereits widerrufen.
  app.get('/v1/media-grants/:token', async (request, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow')
    // Wie die oeffentlichen Einwilligungs-Token-Seiten aus Paket 015 (checkRateLimit, weiter unten
    // in derselben Funktion definiert, aber zur Aufrufzeit laengst initialisiert): ohne Limit loest
    // jeder Aufruf eine unauthentifizierte DB-Abfrage und potenziell einen Storage-Download aus.
    if (!checkRateLimit(`media-grant:${request.ip}`, 60, 60_000)) {
      return reply.code(429).send({ error: 'rate_limited', correlationId: request.id })
    }
    const params = z.object({ token: z.string().min(1) }).parse(request.params)
    const service = supabaseClients.forService()
    const tokenHash = createHash('sha256').update(params.token).digest('hex')
    const grant = await service.from('publication_media_grants').select('media_derivative_id, expires_at, revoked_at').eq('token_hash', tokenHash).maybeSingle()
    if (grant.error) throw grant.error
    if (!grant.data || grant.data.revoked_at !== null || new Date(grant.data.expires_at as string).getTime() < Date.now()) {
      return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    }
    const derivative = await service.from('media_derivatives').select('bucket_id, object_path, mime_type, status').eq('id', grant.data.media_derivative_id as string).maybeSingle()
    if (derivative.error) throw derivative.error
    if (!derivative.data || derivative.data.status !== 'ready') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const download = await service.storage.from(derivative.data.bucket_id as string).download(derivative.data.object_path as string)
    if (download.error || !download.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const markAccessed = await service.from('publication_media_grants').update({ accessed_at: new Date().toISOString() }).eq('token_hash', tokenHash)
    if (markAccessed.error) request.log.error({ err: markAccessed.error, correlationId: request.id }, 'publication_media_grants accessed_at update failed')
    const bytes = Buffer.from(await download.data.arrayBuffer())
    return reply
      .header('content-type', derivative.data.mime_type as string)
      .header('content-length', bytes.byteLength)
      .header('x-content-type-options', 'nosniff')
      .send(bytes)
  })
}
