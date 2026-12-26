import { PeopleListQuerySchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { loadPeopleList } from '../services/peopleList.js'
import { loadAccountRecord } from '../services/personAccess.js'
import { loadPersonRecord } from '../services/personRecord.js'
import type { ApiRouteContext } from './context.js'

/** Registriert die Liste aller, die zu einer Gruppe gehoeren, die einzelne Person und ein Konto ohne Person (Plan 061). */
export function registerPeopleRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, roleProvider, moduleStatusProvider, supabaseClients } = context

  app.get('/v1/organizations/:id/people', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const query = PeopleListQuerySchema.parse(request.query)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider, moduleStatusProvider }
    const result = await loadPeopleList(clients, auth, params.id, query)
    if (result === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (result === 'forbidden') return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    return reply.code(200).header('cache-control', 'private, no-store').send(result)
  })

  app.get('/v1/people/:id/record', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider, moduleStatusProvider }
    const record = await loadPersonRecord(clients, auth, params.id)
    if (!record) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    return reply.code(200).header('cache-control', 'private, no-store').send(record)
  })

  app.get('/v1/organizations/:id/accounts/:accountId', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema, accountId: UuidSchema }).parse(request.params)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider, moduleStatusProvider }
    const record = await loadAccountRecord(clients, auth, params.id, params.accountId)
    if (!record) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    return reply.code(200).header('cache-control', 'private, no-store').send(record)
  })
}
