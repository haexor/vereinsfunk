import { PostListQuerySchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { loadPostDetail } from '../services/postDetail.js'
import { loadPostList } from '../services/postList.js'
import { isScheduledPublishingAvailable } from '../services/publishingAvailability.js'
import type { ApiRouteContext } from './context.js'

/** Registriert das Lesen von Beitraegen fuer Beitragsliste und Beitragsseite. */
export function registerPostRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { environment, requireAuth, roleProvider, supabaseClients } = context

  app.get('/v1/posts', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const query = PostListQuerySchema.parse(request.query)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider }
    return reply.code(200).send(await loadPostList(clients, auth, query, request.log))
  })

  app.get('/v1/posts/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const auth = request.auth!
    const detail = await loadPostDetail({ client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider }, auth, params.id,
      () => isScheduledPublishingAvailable(environment, () => supabaseClients.forService()))
    if (!detail) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const missing = detail.media.filter((item) => item.isReady && !item.signedUrl).map((item) => item.id)
    if (missing.length > 0) request.log.error({ postId: detail.id, postMediaIds: missing, correlationId: request.id }, 'rendered media could not be signed')
    return reply.code(200).send(detail)
  })
}
