import {
  CreateDepartmentRequestSchema,
  CreateTeamRequestSchema,
  DepartmentSchema,
  TeamSchema,
  UpdateDepartmentRequestSchema,
  UpdateTeamRequestSchema,
  UuidSchema,
} from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { mapDepartmentRow, mapTeamRow } from '../apiMappers.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'
import { isTeamNameTakenError } from '../supabase.js'

export function registerStructureRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

app.post('/v1/organizations/:orgId/departments', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ orgId: UuidSchema }).parse(request.params)
  const input = CreateDepartmentRequestSchema.parse(request.body)
  // Neue Abteilungen veraendern die Vereinsstruktur insgesamt. Das ist eine
  // Vereinsverwaltungsaufgabe, keine Verwaltungsaufgabe einer einzelnen Abteilung.
  if (!(await requirePermission(request, reply, 'organization.manage', { organizationId: params.orgId }))) return
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const rpc = await client.rpc('create_department', { target_organization_id: params.orgId, department_name: input.name })
  if (rpc.error) {
    if (rpc.error.message.includes('structure limit reached')) return reply.code(409).send({ error: 'structure_limit_reached', correlationId: request.id })
    throw rpc.error
  }
  const department = await client.from('departments').select('id, organization_id, name, slug, archived_at, created_at').eq('id', rpc.data as string).single()
  if (department.error) throw department.error
  await recordAuditEvent(request, { organizationId: params.orgId, action: 'department.created', entityType: 'departments', entityId: department.data.id, metadata: { name: input.name } })
  return reply.code(201).send(DepartmentSchema.parse(mapDepartmentRow(department.data)))
})

app.patch('/v1/departments/:id', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ id: UuidSchema }).parse(request.params)
  const input = UpdateDepartmentRequestSchema.parse(request.body)
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const existing = await client.from('departments').select('organization_id').eq('id', params.id).maybeSingle()
  if (existing.error) throw existing.error
  if (!existing.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  // departmentId gehoert in den Scope: der RoleProvider liest Abteilungsrollen nur dann, und
  // departments_update/_delete erlauben department_admin genau seine eigene Abteilung.
  if (!(await requirePermission(request, reply, 'department.manage', { organizationId: existing.data.organization_id as string, departmentId: params.id }))) return
  const payload: Record<string, unknown> = {}
  if (input.name !== undefined) payload.name = input.name
  if (input.archived !== undefined) payload.archived_at = input.archived ? new Date().toISOString() : null
  const update = await client.from('departments').update(payload).eq('id', params.id).select('id, organization_id, name, slug, archived_at, created_at').single()
  if (update.error) {
    if (update.error.message.includes('structure limit reached')) return reply.code(409).send({ error: 'structure_limit_reached', correlationId: request.id })
    throw update.error
  }
  await recordAuditEvent(request, { organizationId: existing.data.organization_id, action: 'department.updated', entityType: 'departments', entityId: params.id, metadata: payload })
  return reply.code(200).send(DepartmentSchema.parse(mapDepartmentRow(update.data)))
})

app.delete('/v1/departments/:id', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ id: UuidSchema }).parse(request.params)
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const existing = await client.from('departments').select('organization_id').eq('id', params.id).maybeSingle()
  if (existing.error) throw existing.error
  if (!existing.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  if (!(await requirePermission(request, reply, 'department.manage', { organizationId: existing.data.organization_id as string, departmentId: params.id }))) return
  const del = await client.from('departments').delete().eq('id', params.id).select('id')
  if (del.error) {
    if (del.error.message.includes('the last department')) return reply.code(409).send({ error: 'last_department_cannot_be_deleted', correlationId: request.id })
    if (del.error.message.includes('cannot be deleted')) return reply.code(409).send({ error: 'department_delete_blocked', correlationId: request.id })
    throw del.error
  }
  // PostgREST reports no error when RLS filters the target row out of a DELETE -- it simply
  // matches zero rows (see supabase/tests' pgTAP regression for this). Without checking the
  // returned row count, a caller without department.manage in this row's scope would see a
  // misleading 204 for a department that still exists (found in this package's review).
  if (del.data.length === 0) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
  await recordAuditEvent(request, { organizationId: existing.data.organization_id, action: 'department.deleted', entityType: 'departments', entityId: params.id })
  return reply.code(204).send()
})

app.post('/v1/departments/:id/teams', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ id: UuidSchema }).parse(request.params)
  const input = CreateTeamRequestSchema.parse(request.body)
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const department = await client.from('departments').select('organization_id').eq('id', params.id).maybeSingle()
  if (department.error) throw department.error
  if (!department.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  if (!(await requirePermission(request, reply, 'team.manage', { organizationId: department.data.organization_id as string, departmentId: params.id }))) return
  const insert = await client
    .from('teams')
    .insert({ organization_id: department.data.organization_id, department_id: params.id, name: input.name })
    .select('id, organization_id, department_id, name, age_group, competition, source_id, archived_at, created_at')
    .single()
  if (insert.error) {
    if (insert.error.message.includes('structure limit reached')) return reply.code(409).send({ error: 'structure_limit_reached', correlationId: request.id })
    if (isTeamNameTakenError(insert.error)) return reply.code(409).send({ error: 'team_name_taken', correlationId: request.id })
    throw insert.error
  }
  await recordAuditEvent(request, { organizationId: department.data.organization_id, action: 'team.created', entityType: 'teams', entityId: insert.data.id, metadata: { name: input.name, departmentId: params.id } })
  return reply.code(201).send(TeamSchema.parse(mapTeamRow(insert.data)))
})

app.patch('/v1/teams/:id', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ id: UuidSchema }).parse(request.params)
  const input = UpdateTeamRequestSchema.parse(request.body)
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const existing = await client.from('teams').select('organization_id, department_id').eq('id', params.id).maybeSingle()
  if (existing.error) throw existing.error
  if (!existing.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  if (!(await requirePermission(request, reply, 'team.manage', { organizationId: existing.data.organization_id as string, departmentId: existing.data.department_id as string }))) return
  const payload: Record<string, unknown> = {}
  if (input.name !== undefined) payload.name = input.name
  if (input.archived !== undefined) payload.archived_at = input.archived ? new Date().toISOString() : null
  const update = await client.from('teams').update(payload).eq('id', params.id).select('id, organization_id, department_id, name, age_group, competition, source_id, archived_at, created_at').single()
  if (update.error) {
    if (update.error.message.includes('structure limit reached')) return reply.code(409).send({ error: 'structure_limit_reached', correlationId: request.id })
    if (isTeamNameTakenError(update.error)) return reply.code(409).send({ error: 'team_name_taken', correlationId: request.id })
    throw update.error
  }
  await recordAuditEvent(request, { organizationId: existing.data.organization_id, action: 'team.updated', entityType: 'teams', entityId: params.id, metadata: payload })
  return reply.code(200).send(TeamSchema.parse(mapTeamRow(update.data)))
})

app.delete('/v1/teams/:id', async (request, reply) => {
  if (!(await requireAuth(request, reply))) return
  const params = z.object({ id: UuidSchema }).parse(request.params)
  const client = supabaseClients.forUser(request.auth!.accessToken)
  const existing = await client.from('teams').select('organization_id, department_id').eq('id', params.id).maybeSingle()
  if (existing.error) throw existing.error
  if (!existing.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
  if (!(await requirePermission(request, reply, 'team.manage', { organizationId: existing.data.organization_id as string, departmentId: existing.data.department_id as string }))) return
  const del = await client.from('teams').delete().eq('id', params.id).select('id')
  if (del.error) {
    if (del.error.message.includes('cannot be deleted')) return reply.code(409).send({ error: 'team_delete_blocked', correlationId: request.id })
    throw del.error
  }
  if (del.data.length === 0) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
  await recordAuditEvent(request, { organizationId: existing.data.organization_id, action: 'team.deleted', entityType: 'teams', entityId: params.id })
  return reply.code(204).send()
})

}
