import { ChangePostTextRequestSchema, OccasionPostsQuerySchema, PostListQuerySchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { loadPostDetail } from '../services/postDetail.js'
import { loadOccasionPosts } from '../services/occasionPosts.js'
import { loadPostList } from '../services/postList.js'
import { isScheduledPublishingAvailable } from '../services/publishingAvailability.js'
import { toPermissionScope } from '../services/scopeAuthorization.js'
import type { ApiRouteContext } from './context.js'

const TEXT_CHANGE_ERRORS: Record<string, { statusCode: number; error: string }> = {
  not_found: { statusCode: 404, error: 'not_found' },
  insufficient_permission: { statusCode: 403, error: 'forbidden' },
  version_not_current: { statusCode: 409, error: 'version_not_current' },
  invalid_status: { statusCode: 409, error: 'invalid_status' },
  invalid_text: { statusCode: 422, error: 'invalid_text' },
}

/** Registriert Beitragsliste, Beitragsseite und das Aendern des Textes. */
export function registerPostRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { environment, requireAuth, requirePermission, roleProvider, supabaseClients } = context

  app.get('/v1/posts', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const query = PostListQuerySchema.parse(request.query)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider }
    return reply.code(200).send(await loadPostList(clients, auth, query, request.log))
  })

  app.get('/v1/occasion-posts', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const query = OccasionPostsQuerySchema.parse(request.query)
    return reply.code(200).send(await loadOccasionPosts({ client: supabaseClients.forUser(request.auth!.accessToken), service: supabaseClients.forService() }, query))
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

  // Neue Fassung mit geaendertem Text. Bilder und ihre Reihenfolge gehen mit.
  app.post('/v1/posts/:id/versions', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = ChangePostTextRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const post = await client.from('posts').select('organization_id, department_id, team_id').eq('id', params.id).maybeSingle()
    if (post.error) throw post.error
    if (!post.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    // Prueft auch, ob Social Media gebucht ist. Ob es dieser Beitrag sein darf, entscheidet change_post_text().
    if (!(await requirePermission(request, reply, 'post.create', toPermissionScope(post.data.organization_id, post.data.department_id, post.data.team_id)))) return
    const changed = await client.rpc('change_post_text', {
      target_post_id: params.id, expected_version_id: input.expectedVersionId, new_title: input.title, new_caption: input.caption,
    })
    if (changed.error) {
      const known = TEXT_CHANGE_ERRORS[changed.error.message]
      if (!known) throw changed.error
      return reply.code(known.statusCode).send({ error: known.error, correlationId: request.id })
    }
    return reply.code(201).send({ postVersionId: UuidSchema.parse(changed.data) })
  })
}
