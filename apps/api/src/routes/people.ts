import { ConnectPersonAccountRequestSchema, PeopleListQuerySchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { loadGroupSizes, loadPeopleList } from '../services/peopleList.js'
import { loadAccountRecord } from '../services/personAccess.js'
import { loadPersonRecord } from '../services/personRecord.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'

/** Registriert die Liste aller, die zu einer Gruppe gehoeren, die einzelne Person und ein Konto ohne Person (Plan 061). */
export function registerPeopleRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, roleProvider, moduleStatusProvider, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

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

  app.get('/v1/organizations/:id/group-sizes', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const auth = request.auth!
    const clients = { client: supabaseClients.forUser(auth.accessToken), service: supabaseClients.forService(), roleProvider, moduleStatusProvider }
    return reply.code(200).header('cache-control', 'private, no-store').send(await loadGroupSizes(clients, auth, params.id))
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

  // Das Recht prueft connect_person_account; hier entscheidet RLS nur, ob es die Person fuer den Anfragenden gibt.
  app.post('/v1/people/:id/account', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = ConnectPersonAccountRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const person = await client.from('directory_people').select('organization_id').eq('id', params.id).maybeSingle()
    if (person.error) throw person.error
    if (!person.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const connected = await client.rpc('connect_person_account', { target_person_id: params.id, target_email: input.email })
    if (connected.error) {
      const { message } = connected.error
      if (message.includes('insufficient_permission')) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      if (message.includes('account_not_found')) return reply.code(404).send({ error: 'account_not_found', correlationId: request.id })
      if (message.includes('person_has_account')) return reply.code(409).send({ error: 'person_has_account', correlationId: request.id })
      throw connected.error
    }
    await recordAuditEvent(request, {
      organizationId: person.data.organization_id as string, action: 'directory_person.account_connected', entityType: 'directory_people', entityId: params.id, metadata: { profileId: connected.data as string },
    })
    return reply.code(204).send()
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
