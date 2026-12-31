import type { FastifyInstance } from 'fastify'
import { deleteAccount, loadAccountDeletionBlockers } from '../services/accountDeletion.js'
import type { ApiRouteContext } from './context.js'

// specs/011: eine Person loescht ihr eigenes Konto. Welches, sagt allein das Token.
export function registerAccountRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, supabaseClients, checkRateLimit } = context

  app.get('/v1/me/account-deletion', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    return reply.code(200).send({ blockers: await loadAccountDeletionBlockers(supabaseClients.forService(), request.auth!.userId) })
  })

  app.delete('/v1/me/account', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const accountId = request.auth!.userId
    if (!checkRateLimit(`account-deletion:${accountId}`, 5, 10 * 60_000)) {
      return reply.code(429).send({ error: 'rate_limited', correlationId: request.id })
    }
    const result = await deleteAccount(supabaseClients.forService(), accountId, request.id)
    if (result.status === 'blocked') {
      return reply.code(409).send({ error: 'account_deletion_blocked', blockers: result.blockers, correlationId: request.id })
    }
    if (result.status === 'incomplete') {
      request.log.error({ err: result.error }, 'account deletion: auth user could not be removed')
      return reply.code(502).send({ error: 'account_deletion_incomplete', correlationId: request.id })
    }
    return reply.code(204).send()
  })
}
