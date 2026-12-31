import { CreatePersonAssignmentRequestSchema, PersonAssignmentSchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { ASSIGNMENT_COLUMNS, type AssignmentRow } from '../services/personGroups.js'
import { resolveDirectoryScope, toPermissionScope } from '../services/scopeAuthorization.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'

const toResponse = (row: AssignmentRow) => PersonAssignmentSchema.parse({ id: row.id, departmentId: row.department_id, teamId: row.team_id })

export function registerPersonAssignmentRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  // Zuordnen darf, wer die Person sieht UND das Verzeichnis der Zielgruppe (specs/010, FR-003).
  app.post('/v1/directory-people/:id/assignments', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = CreatePersonAssignmentRequestSchema.parse(request.body)
    const person = await supabaseClients.forUser(request.auth!.accessToken).from('directory_people').select('organization_id').eq('id', params.id).maybeSingle()
    if (person.error) throw person.error
    if (!person.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const organizationId = person.data.organization_id as string
    const service = supabaseClients.forService()
    const scope = await resolveDirectoryScope(service, organizationId, input.departmentId, input.teamId)
    if (scope === null) return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
    if (!(await requirePermission(request, reply, 'directory.read', scope))) return

    const insert = await service.from('directory_person_assignments')
      .insert({ organization_id: organizationId, person_id: params.id, department_id: input.departmentId, team_id: input.teamId })
      .select(ASSIGNMENT_COLUMNS).single()
    if (insert.error) {
      if (insert.error.code === '23505') return reply.code(409).send({ error: 'assignment_exists', correlationId: request.id })
      throw insert.error
    }
    await recordAuditEvent(request, {
      organizationId, action: 'directory_person.assigned', entityType: 'directory_people', entityId: params.id,
      metadata: { departmentId: input.departmentId, teamId: input.teamId },
    })
    return reply.code(201).send(toResponse(insert.data as AssignmentRow))
  })

  // Entfernen darf, wer das Verzeichnis genau dieser Gruppe sieht. Punkte bleiben, der Kadereintrag wird inaktiv.
  app.delete('/v1/directory-people/:id/assignments/:assignmentId', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema, assignmentId: UuidSchema }).parse(request.params)
    const person = await supabaseClients.forUser(request.auth!.accessToken).from('directory_people').select('organization_id, source_id, source_updated_at').eq('id', params.id).maybeSingle()
    if (person.error) throw person.error
    if (!person.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const organizationId = person.data.organization_id as string
    const service = supabaseClients.forService()
    const found = await service.from('directory_person_assignments').select(ASSIGNMENT_COLUMNS).eq('id', params.assignmentId).eq('person_id', params.id).maybeSingle()
    if (found.error) throw found.error
    if (!found.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const assignment = found.data as AssignmentRow
    if (!(await requirePermission(request, reply, 'directory.read', toPermissionScope(organizationId, assignment.department_id, assignment.team_id)))) return

    // Sonst setzte ein aelterer Quellenstand die entfernte Zuordnung wieder, auch eine von Hand gesetzte, die
    // die Quelle ebenso nennt. Nur bei Quellen mit Aenderungsdatum: Ohne eines ueberspraenge der Abgleich die
    // markierte Person fuer immer, mit Name, Status und Mannschaft. Dort gewinnt weiterhin die Quelle.
    if (person.data.source_id && person.data.source_updated_at) {
      const marked = await service.from('directory_people').update({ source_updated_at: new Date().toISOString() }).eq('id', params.id)
      if (marked.error) throw marked.error
    }
    // Den Kadereintrag setzt die Datenbank inaktiv (deactivate_unassigned_players).
    const removed = await service.from('directory_person_assignments').delete().eq('id', assignment.id)
    if (removed.error) throw removed.error
    await recordAuditEvent(request, {
      organizationId, action: 'directory_person.unassigned', entityType: 'directory_people', entityId: params.id,
      metadata: { departmentId: assignment.department_id, teamId: assignment.team_id },
    })
    return reply.code(204).send()
  })
}
