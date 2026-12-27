import { EntryCancellationSchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { CLUB_EVENT_ENTRIES, FIXTURE_ENTRIES, sameEntry, type EntryKind } from '../services/calendarEntries.js'
import { toPermissionScope } from '../services/scopeAuthorization.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'

const KeySchema = z.string().trim().min(1).max(200)
type Row = Record<string, unknown>

/** Plan 062: Spiele und Termine von Hand. Geschrieben wird nur hier, mit Service Role nach der Rechtepruefung. */
export function registerCalendarEntryRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  register(app, context, FIXTURE_ENTRIES)
  register(app, context, CLUB_EVENT_ENTRIES)
}

function register<Input extends { departmentId: string | null; teamId: string | null }>(app: FastifyInstance, context: ApiRouteContext, kind: EntryKind<Input>): void {
  const { requireAuth, requirePermission, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  const reject = (request: FastifyRequest, reply: FastifyReply, code: number, error: string) => {
    request.log.warn({ error, correlationId: request.id }, `${kind.entity} write rejected`)
    return reply.code(code).send({ error, correlationId: request.id })
  }
  const allowed = (request: FastifyRequest, reply: FastifyReply, organizationId: string, group: { departmentId: string | null; teamId: string | null }) =>
    requirePermission(request, reply, kind.permission, toPermissionScope(organizationId, group.departmentId, group.teamId))
  const audit = (request: FastifyRequest, action: string, row: Row) => recordAuditEvent(request, {
    organizationId: row.organization_id as string, action: `${kind.entity}.${action}`, entityType: kind.entity, entityId: row.id as string,
    metadata: { departmentId: row.department_id, teamId: row.team_id },
  })
  const timeZoneOf = async (organizationId: string) => {
    const organization = await supabaseClients.forService().from('organizations').select('timezone').eq('id', organizationId).single()
    if (organization.error) throw organization.error
    return organization.data.timezone as string
  }
  // Unbekannte Gruppe: die zusammengesetzten Fremdschluessel lehnen sie ab.
  const isUnknownGroup = (error: { code?: string }) => error.code === '23503'

  app.post(`/v1/organizations/:id/${kind.path}`, async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const organizationId = UuidSchema.parse((request.params as { id: string }).id)
    const key = KeySchema.safeParse(request.headers['idempotency-key'])
    if (!key.success) return reject(request, reply, 400, 'invalid_idempotency_key')
    const input = kind.schema.parse(request.body)
    if (!(await allowed(request, reply, organizationId, input))) return
    const service = supabaseClients.forService()
    const values = kind.toRow(input, null, await timeZoneOf(organizationId))
    const created = await service.from(kind.table)
      .insert({ ...values, organization_id: organizationId, created_by: request.auth!.userId, idempotency_key: key.data })
      .select(kind.columns).single()
    if (created.error) {
      if (isUnknownGroup(created.error)) return reject(request, reply, 404, 'not_found')
      if (created.error.code !== '23505') throw created.error
      // Zweites Absenden: derselbe Eintrag, aber nur fuer dieselbe Person.
      const existing = await service.from(kind.table).select(kind.columns).eq('organization_id', organizationId).eq('idempotency_key', key.data).eq('created_by', request.auth!.userId).maybeSingle()
      if (existing.error) throw existing.error
      if (!existing.data) return reject(request, reply, 409, 'idempotency_key_reused')
      // Zwischen den Versuchen geaendert: nicht so tun, als waere das gespeichert.
      if (!sameEntry(existing.data as unknown as Row, values)) return reject(request, reply, 409, 'already_saved')
      return reply.code(200).send(kind.map(existing.data as unknown as Row))
    }
    const row = created.data as unknown as Row
    await audit(request, 'created', row)
    return reply.code(201).send(kind.map(row))
  })

  // Die Zeile, wie die Person sie lesen darf, mit geprueftem Recht in ihrer Gruppe.
  async function editable(request: FastifyRequest, reply: FastifyReply): Promise<Row | null> {
    if (!(await requireAuth(request, reply))) return null
    const id = UuidSchema.parse((request.params as { id: string }).id)
    const found = await supabaseClients.forUser(request.auth!.accessToken).from(kind.table).select(`${kind.columns}, idempotency_key`).eq('id', id).maybeSingle()
    if (found.error) throw found.error
    if (!found.data) { await reject(request, reply, 404, 'not_found'); return null }
    const row = found.data as unknown as Row
    if (!(await allowed(request, reply, row.organization_id as string, { departmentId: row.department_id as string | null, teamId: row.team_id as string | null }))) return null
    if (row.source_id !== null) { await reject(request, reply, 409, 'managed_by_source'); return null }
    return row
  }

  async function isReferenced(row: Row): Promise<boolean> {
    for (const { table, column } of kind.references) {
      const found = await supabaseClients.forService().from(table).select(column).eq('organization_id', row.organization_id as string).eq(column, row.id as string).limit(1)
      if (found.error) throw found.error
      if (found.data.length > 0) return true
    }
    return false
  }

  app.patch(`/v1/${kind.path}/:id`, async (request, reply) => {
    const current = await editable(request, reply)
    if (!current) return reply
    const organizationId = current.organization_id as string
    const cancellation = EntryCancellationSchema.safeParse(request.body)
    let patch: Row
    if (cancellation.success) {
      patch = kind.cancelledRow(cancellation.data.cancelled, current)
    } else {
      const input = kind.schema.parse(request.body)
      // Beim Verschieben braucht es das Recht auch in der neuen Gruppe.
      if (!(await allowed(request, reply, organizationId, input))) return reply
      // Beitraege und Auswertung blieben sonst in der alten Gruppe zurueck.
      const moves = input.departmentId !== current.department_id || input.teamId !== current.team_id
      if (moves && await isReferenced(current)) return reject(request, reply, 409, 'group_locked')
      patch = kind.toRow(input, current, await timeZoneOf(organizationId))
    }
    // source_id in der Schreibabfrage: ein gleichzeitiger Abgleich kommt nicht dazwischen.
    const updated = await supabaseClients.forService().from(kind.table).update(patch).eq('id', current.id as string).is('source_id', null).select(kind.columns).maybeSingle()
    if (updated.error) {
      if (isUnknownGroup(updated.error)) return reject(request, reply, 404, 'not_found')
      throw updated.error
    }
    if (!updated.data) return reject(request, reply, 409, 'managed_by_source')
    const row = updated.data as unknown as Row
    await audit(request, !cancellation.success ? 'updated' : cancellation.data.cancelled ? 'cancelled' : 'restored', row)
    return reply.code(200).send(kind.map(row))
  })

  app.delete(`/v1/${kind.path}/:id`, async (request, reply) => {
    const current = await editable(request, reply)
    if (!current) return reply
    if (await isReferenced(current)) return reject(request, reply, 409, 'entry_in_use')
    const deleted = await supabaseClients.forService().from(kind.table).delete().eq('id', current.id as string).is('source_id', null).select('id')
    if (deleted.error) throw deleted.error
    if (deleted.data.length === 0) return reject(request, reply, 409, 'managed_by_source')
    await audit(request, 'deleted', current)
    return reply.code(204).send()
  })
}
