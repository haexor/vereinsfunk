import {
  CreateMembershipRequestSchema,
  MemberRoleEntrySchema,
  MemberSchema,
  RoleSchema,
  rolesForScopeLevel,
  ScopeLevelSchema,
  UpdateMembershipExpiryRequestSchema,
  UpdateMembershipPermissionsRequestSchema,
  UpdateMembershipRequestSchema,
  UuidSchema,
  type ScopeLevel,
} from '@vereinsfunk/contracts'
import { canAssignRole, canRemoveRole, permissions, type Permission, type Role } from '@vereinsfunk/authorization'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { membershipTableFor } from '../apiMappers.js'
import { GRANT_COLUMNS, toGrant, type GrantRow } from '../grants.js'
import type { PermissionScope } from '../auth.js'
import { fetchAllRows, fetchAllRowsForIds, parseSupabaseData } from '../supabase.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'
import { membershipCapabilities, resolveMembershipScope, resolveRolesForScopes, toPermissionScope } from '../services/scopeAuthorization.js'

// Jede Mitgliedschaftstabelle traegt nur die Scope-Spalten ihrer Ebene: organization_memberships
// hat weder department_id noch team_id, department_memberships kein team_id. Eine gemeinsame
// Spaltenliste liess PostgREST fuer Vereins- und Abteilungsmitgliedschaften mit 42703 scheitern.
const MEMBERSHIP_COLUMNS: Readonly<Record<ScopeLevel, string>> = {
  organization: `organization_id, user_id, ${GRANT_COLUMNS}`,
  department: `organization_id, department_id, user_id, ${GRANT_COLUMNS}`,
  team: `organization_id, department_id, team_id, user_id, ${GRANT_COLUMNS}`,
}
const MembershipRowSchema = z.object({
  organization_id: UuidSchema,
  department_id: UuidSchema.nullish(),
  team_id: UuidSchema.nullish(),
  user_id: UuidSchema,
  role: RoleSchema,
  added_permissions: z.array(z.string()).optional(),
  removed_permissions: z.array(z.string()).optional(),
})

export function registerMemberRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, supabaseClients, roleProvider } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  /**
   * Laedt eine Mitgliedschaft der angefragten Ebene, prueft permission in ihrem Scope und liefert
   * zusaetzlich die Rollen des Anfragenden dort. Sendet 404 bzw. die Ablehnung von
   * requirePermission und liefert dann null.
   */
  async function loadMembership(
    request: FastifyRequest, reply: FastifyReply, client: SupabaseClient, level: ScopeLevel, membershipId: string,
    permission: 'member.invite' | 'member.remove',
  ) {
    const existing = await client.from(membershipTableFor(level)).select(MEMBERSHIP_COLUMNS[level]).eq('id', membershipId).maybeSingle()
    if (existing.error) throw existing.error
    if (!existing.data) {
      reply.code(404).send({ error: 'not_found', correlationId: request.id })
      return null
    }
    const row = parseSupabaseData(MembershipRowSchema, existing.data)
    const scope = toPermissionScope(row.organization_id, row.department_id, row.team_id)
    if (!(await requirePermission(request, reply, permission, scope))) return null
    const roles = await roleProvider.rolesForScope(request.auth!, scope)
    const scopeId = level === 'organization' ? row.organization_id : level === 'department' ? row.department_id! : row.team_id!
    return { scope, scopeId, userId: row.user_id, role: row.role, grant: toGrant(row), roles }
  }

  app.get('/v1/organizations/:id/members', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const [orgRows, deptRows, teamRows] = await Promise.all([
      fetchAllRows<{ id: string; user_id: string; expires_at: string | null } & GrantRow>((from, to) =>
        client.from('organization_memberships').select('id, user_id, role, expires_at, added_permissions, removed_permissions').eq('organization_id', params.id).order('id', { ascending: true }).range(from, to),
      ),
      fetchAllRows<{ id: string; user_id: string; expires_at: string | null; department_id: string } & GrantRow>((from, to) =>
        client.from('department_memberships').select('id, user_id, role, expires_at, department_id, added_permissions, removed_permissions').eq('organization_id', params.id).order('id', { ascending: true }).range(from, to),
      ),
      fetchAllRows<{ id: string; user_id: string; expires_at: string | null; team_id: string; department_id: string } & GrantRow>((from, to) =>
        client.from('team_memberships').select('id, user_id, role, expires_at, team_id, department_id, added_permissions, removed_permissions').eq('organization_id', params.id).order('id', { ascending: true }).range(from, to),
      ),
    ])

    const userIds = new Set<string>()
    for (const row of [...orgRows, ...deptRows, ...teamRows]) userIds.add(row.user_id)
    // Ein einzelnes .in() mit allen Nutzer-IDs waere doppelt begrenzt: max_rows=1000 kappt die
    // Antwort (derselbe Grund wie bei fetchAllRows oben), und die IDs stehen als Query-String in
    // der URL, die schon bei einigen hundert UUIDs die Header-Grenze des Gateways reisst. Ohne
    // Bloecke fielen betroffene Mitglieder still auf "Unbekannt" zurueck.
    const profiles = await fetchAllRowsForIds<{ id: string; display_name: string }>(Array.from(userIds), (batch, from, to) =>
      client.from('profiles').select('id, display_name').in('id', batch).order('id', { ascending: true }).range(from, to),
    )
    const displayNameById = new Map(profiles.map((row) => [row.id, row.display_name]))

    // Capability-Felder (Paket 023): fuer jede eindeutige Ebene in dieser Antwort einmal die
    // Rollen DES ANFRAGENDEN nachschlagen (nicht die des jeweiligen Mitglieds), dann daraus fuer
    // jede Zeile ableiten, ob er sie aendern/entfernen/befristen darf -- dieselben Funktionen, die
    // PATCH/DELETE /v1/memberships selbst durchsetzen. Eine Ebene wird dabei nur einmal
    // nachgeschlagen, auch wenn mehrere Mitglieder ihr angehoeren. resolveRolesForScopes loest alle
    // Ebenen in konstant drei Abfragen auf (Plan 031) statt einer Abfrage je Abteilung/Team.
    const uniqueDepartmentIds = new Set(deptRows.map((row) => row.department_id))
    const uniqueTeams = new Map(teamRows.map((row) => [row.team_id, row.department_id]))
    const scopes: PermissionScope[] = [
      { organizationId: params.id },
      ...Array.from(uniqueDepartmentIds).map((departmentId) => ({ organizationId: params.id, departmentId })),
      ...Array.from(uniqueTeams.entries()).map(([teamId, departmentId]) => ({ organizationId: params.id, departmentId, teamId })),
    ]
    const rolesByScopeKey = await resolveRolesForScopes(roleProvider, request.auth!, scopes)
    function capabilitiesFor(scope: ScopeLevel, scopeId: string, row: GrantRow) {
      return membershipCapabilities(rolesByScopeKey.get(scope === 'organization' ? 'organization' : `${scope}:${scopeId}`) ?? [], toGrant(row))
    }

    const membersById = new Map<string, { userId: string; displayName: string; roles: unknown[] }>()
    const addRole = (userId: string, entry: unknown) => {
      const existing = membersById.get(userId)
      if (existing) existing.roles.push(entry)
      else membersById.set(userId, { userId, displayName: displayNameById.get(userId) ?? 'Unbekannt', roles: [entry] })
    }
    for (const row of orgRows) {
      addRole(row.user_id, { membershipId: row.id, scope: 'organization', scopeId: params.id, role: row.role, expiresAt: row.expires_at, added: row.added_permissions ?? [], removed: row.removed_permissions ?? [], ...capabilitiesFor('organization', params.id, row) })
    }
    for (const row of deptRows) {
      addRole(row.user_id, { membershipId: row.id, scope: 'department', scopeId: row.department_id, role: row.role, expiresAt: row.expires_at, added: row.added_permissions ?? [], removed: row.removed_permissions ?? [], ...capabilitiesFor('department', row.department_id, row) })
    }
    for (const row of teamRows) {
      addRole(row.user_id, { membershipId: row.id, scope: 'team', scopeId: row.team_id, role: row.role, expiresAt: row.expires_at, added: row.added_permissions ?? [], removed: row.removed_permissions ?? [], ...capabilitiesFor('team', row.team_id, row) })
    }

    return reply.code(200).send(Array.from(membersById.values()).map((member) => MemberSchema.parse(member)))
  })

  app.post('/v1/memberships', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const input = CreateMembershipRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const scope = await resolveMembershipScope(supabaseClients.forService(), input.scope, input.scopeId)
    if (!scope) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermission(request, reply, 'member.invite', scope))) return
    const roles = await roleProvider.rolesForScope(request.auth!, scope)
    if (!canAssignRole(roles, input.role)) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    const table = membershipTableFor(input.scope)
    const row: Record<string, unknown> = { organization_id: scope.organizationId, user_id: input.userId, role: input.role }
    if (input.scope === 'department') row.department_id = input.scopeId
    if (input.scope === 'team') {
      row.department_id = scope.departmentId
      row.team_id = input.scopeId
    }
    const insert = await client.from(table).insert(row).select('id, user_id, role, expires_at').single()
    if (insert.error) {
      if (insert.error.code === '23505') return reply.code(409).send({ error: 'already_a_member', correlationId: request.id })
      if (insert.error.code === '22P02') return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
      // Anders als die Organisations- und Einladungsroute schreibt diese hier direkt in die
      // Tabelle, laeuft also unmittelbar in den Trigger aus
      // 2026080602_platform_admin_separation.sql.
      if (insert.error.message.includes('platform_admin_cannot_hold_membership')) {
        return reply.code(409).send({ error: 'platform_admin_cannot_hold_membership', correlationId: request.id })
      }
      // requirePermission oben prueft nur die Rolle, nicht `policy_settings.invite_allowed`
      // (Paket 023) -- das ist ausschliesslich in der *_memberships_insert-Policy selbst
      // verdrahtet und kann deshalb erst hier, als abgelehntes Insert, sichtbar werden.
      if (insert.error.code === '42501') return reply.code(403).send({ error: 'invite_not_allowed', correlationId: request.id })
      throw insert.error
    }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'membership.created',
      entityType: table,
      entityId: insert.data.id as string,
      metadata: { userId: input.userId, role: input.role, scope: input.scope, scopeId: input.scopeId },
    })
    const canRemoveNewRole = membershipCapabilities(roles, insert.data.role as Role)
    return reply.code(201).send(
      MemberRoleEntrySchema.parse({
        membershipId: insert.data.id, scope: input.scope, scopeId: input.scopeId, role: insert.data.role, expiresAt: insert.data.expires_at,
        ...canRemoveNewRole,
      }),
    )
  })

  app.patch('/v1/memberships/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const query = z.object({ scope: ScopeLevelSchema }).parse(request.query)
    const input = UpdateMembershipRequestSchema.parse(request.body)
    // UpdateMembershipRequestSchema traegt scope nicht im Body (das kommt aus der Query) und kann
    // Rolle-gegen-Scope deshalb nicht selbst per superRefine pruefen (anders als
    // CreateMembershipRequestSchema) -- ohne diesen Check waere eine falsche Kombination erst am
    // Enum-Cast beim Insert als ungehandelter 500 sichtbar geworden.
    if (!rolesForScopeLevel(query.scope).includes(input.role)) {
      return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
    }
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const membership = await loadMembership(request, reply, client, query.scope, params.id, 'member.invite')
    if (!membership) return
    const { scope, scopeId, roles } = membership
    // Ein Rollenwechsel ist intern Delete+Insert (siehe Plan 010) -- ohne canRemoveRole gegen die
    // AKTUELLE Rolle koennte z. B. ein organization_admin einen organization_owner degradieren,
    // obwohl canAssignRole eine Neuzuweisung von organization_owner korrekt verweigert (beim
    // Rechte-Review dieses Pakets gefunden).
    if (!canRemoveRole(roles, membership.grant)) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    if (!canAssignRole(roles, input.role)) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    // Delete+Insert als zwei getrennte PostgREST-Aufrufe war nicht atomar: ein fehlschlagender
    // Insert liess die bereits geloeschte alte Mitgliedschaft verloren zurueck, ein durch RLS
    // still gefiltertes Delete fuehrte zu zwei gleichzeitigen Mitgliedschaften (beim
    // Vertraege-Review dieses Pakets gefunden). change_membership_role fuehrt beide Schritte in
    // einer Transaktion aus und wiederholt dieselben Berechtigungs-Checks server-seitig.
    const rpc = await client.rpc('change_membership_role', {
      target_scope: query.scope,
      target_membership_id: params.id,
      target_role: input.role,
    })
    if (rpc.error) {
      if (rpc.error.code === '23505') return reply.code(409).send({ error: 'already_a_member', correlationId: request.id })
      if (rpc.error.message.includes('cannot be removed')) return reply.code(409).send({ error: 'cannot_remove_last_owner', correlationId: request.id })
      if (rpc.error.message.includes('not_found')) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
      throw rpc.error
    }
    const result = rpc.data as { membershipId: string; userId: string; role: string; expiresAt: string | null; fromRole: string }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'membership.role_changed',
      entityType: membershipTableFor(query.scope),
      entityId: result.membershipId,
      metadata: { userId: result.userId, fromRole: result.fromRole, toRole: result.role, scope: query.scope, scopeId },
    })
    const canRemoveNewRole = membershipCapabilities(roles, result.role as Role)
    return reply.code(200).send(
      MemberRoleEntrySchema.parse({
        membershipId: result.membershipId, scope: query.scope, scopeId, role: result.role, expiresAt: result.expiresAt,
        ...canRemoveNewRole,
      }),
    )
  })

  // Getrennt von PATCH /v1/memberships/:id (Paket 023): eine Befristung zu setzen erfordert nicht
  // die can_assign_role-Pruefung einer neuen Rolle, siehe public.set_membership_expiry().
  app.patch('/v1/memberships/:id/expiry', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const query = z.object({ scope: ScopeLevelSchema }).parse(request.query)
    const input = UpdateMembershipExpiryRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const membership = await loadMembership(request, reply, client, query.scope, params.id, 'member.invite')
    if (!membership) return
    const { scope, scopeId, roles } = membership
    // Check gegen die AKTUELLE Zuteilung: wer die Zeile nicht entfernen duerfte, darf sie auch
    // nicht befristen. Dieselben drei Capability-Felder gehen danach in die Antwort.
    const capabilities = membershipCapabilities(roles, membership.grant)
    if (!capabilities.canSetExpiry) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    const rpc = await client.rpc('set_membership_expiry', {
      target_scope: query.scope,
      target_membership_id: params.id,
      target_expires_at: input.expiresAt,
    })
    if (rpc.error) {
      if (rpc.error.message.includes('not_found')) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
      if (rpc.error.message.includes('insufficient_permission')) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      if (rpc.error.message.includes('cannot be removed')) return reply.code(409).send({ error: 'cannot_remove_last_owner', correlationId: request.id })
      throw rpc.error
    }
    const result = rpc.data as { membershipId: string; expiresAt: string | null }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'membership.expiry_changed',
      entityType: membershipTableFor(query.scope),
      entityId: result.membershipId,
      metadata: { userId: membership.userId, expiresAt: result.expiresAt, scope: query.scope, scopeId },
    })
    return reply.code(200).send(
      MemberRoleEntrySchema.parse({
        membershipId: result.membershipId, scope: query.scope, scopeId, role: membership.role, expiresAt: result.expiresAt,
        ...capabilities,
      }),
    )
  })

  // specs/008: einzelne Rechte dazugeben oder abziehen. Die Datenbankfunktion wiederholt alle
  // Pruefungen und vergleicht die erwarteten alten Werte.
  app.patch('/v1/memberships/:scope/:membershipId/permissions', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ scope: ScopeLevelSchema, membershipId: UuidSchema }).parse(request.params)
    const input = UpdateMembershipPermissionsRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const membership = await loadMembership(request, reply, client, params.scope, params.membershipId, 'member.invite')
    if (!membership) return
    const { scope, scopeId, roles } = membership
    // Ein unbekanntes Recht hat niemand; ohne diese Pruefung hiesse die Antwort faelschlich 403.
    if ([...input.added, ...input.removed].some((permission) => !(permissions as readonly string[]).includes(permission))) {
      return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
    }
    const target = { role: membership.role as Role, added: input.added as Permission[], removed: input.removed as Permission[] }
    if (!canRemoveRole(roles, membership.grant) || !canRemoveRole(roles, target)) {
      return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    }
    const rpc = await client.rpc('set_membership_permissions', {
      target_scope: params.scope,
      target_membership_id: params.membershipId,
      new_added: input.added,
      new_removed: input.removed,
      expected_added: input.expected.added,
      expected_removed: input.expected.removed,
    })
    if (rpc.error) {
      if (rpc.error.message.includes('not_found')) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
      if (rpc.error.message.includes('insufficient_permission')) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      if (rpc.error.message.includes('invalid_adjustment')) return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
      if (rpc.error.message.includes('conflict')) return reply.code(409).send({ error: 'conflict', correlationId: request.id })
      throw rpc.error
    }
    const result = rpc.data as { membershipId: string; userId: string; added: string[]; removed: string[]; previousAdded: string[]; previousRemoved: string[] }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'membership.permissions_changed',
      entityType: membershipTableFor(params.scope),
      entityId: result.membershipId,
      metadata: {
        userId: result.userId, scope: params.scope, scopeId,
        added: result.added, removed: result.removed, previousAdded: result.previousAdded, previousRemoved: result.previousRemoved,
      },
    })
    return reply.code(200).send({ membershipId: result.membershipId, added: result.added, removed: result.removed })
  })

  app.delete('/v1/memberships/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const query = z.object({ scope: ScopeLevelSchema }).parse(request.query)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const table = membershipTableFor(query.scope)
    const membership = await loadMembership(request, reply, client, query.scope, params.id, 'member.remove')
    if (!membership) return
    const { scope, roles } = membership
    // Siehe PATCH oben: derselbe Check gegen die aktuelle Zuteilung, sonst kann ein Akteur mit
    // member.remove jemanden entfernen, der maechtiger ist als er selbst.
    if (!canRemoveRole(roles, membership.grant)) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    // Die verantwortliche Person muss nur ihre Organisationsmitgliedschaft behalten (Paket 009) --
    // dieser Guard darf ein Verlassen/Entfernen aus einem Team oder einer Abteilung nicht
    // blockieren, nur den Austritt aus dem Verein selbst (beim Vertraege-Review gefunden).
    if (query.scope === 'organization') {
      const profile = await client.from('organization_profiles').select('responsible_person_profile_id').eq('organization_id', scope.organizationId).maybeSingle()
      if (profile.error) throw profile.error
      if (profile.data?.responsible_person_profile_id === membership.userId) {
        return reply.code(409).send({ error: 'responsible_person_cannot_be_removed', correlationId: request.id })
      }
    }
    // Presserechtliche Verantwortung (Paket 020) ausserhalb des organization-Zweigs: anders als
    // responsible_person_profile_id gibt es fuer editorial_responsible_profile_id keinen Trigger,
    // der eine Vereinsmitgliedschaft erzwingt -- PATCH /v1/channels/:id akzeptiert jede Person mit
    // IRGENDEINER Mitgliedschaft im Verein (isAnyMemberOfOrganization), auch eine rein
    // abteilungs- oder mannschaftsgebundene. Ein Schutz, der nur beim Entfernen der
    // Vereinsmitgliedschaft greift, liesse genau diese Person ungeschuetzt aus ihrer Abteilung
    // oder Mannschaft entfernen, waehrend sie weiterhin als presserechtlich verantwortlich auf
    // einem Kanal benannt bleibt (adversariale Pruefung) -- deshalb unabhaengig vom angefragten
    // Scope. Service-Client: die RLS-Sichtbarkeit von social_connections darf hier keine Rolle
    // spielen, sonst waere der Schutz per fehlender Kanal-Berechtigung umgehbar.
    const editorialResponsible = await supabaseClients
      .forService()
      .from('social_connections')
      .select('id')
      .eq('organization_id', scope.organizationId)
      .eq('editorial_responsible_profile_id', membership.userId)
      // Ein getrennter/archivierter Kanal veroeffentlicht nichts mehr und traegt keine
      // presserechtliche Verantwortung -- ohne diesen Filter bliebe die benannte Person
      // dauerhaft unentfernbar, weil DELETE /v1/channels/:id die Zeile bewusst stehen laesst.
      .is('archived_at', null)
      .limit(1)
    if (editorialResponsible.error) throw editorialResponsible.error
    if (editorialResponsible.data.length > 0) {
      return reply.code(409).send({ error: 'editorial_responsible_cannot_be_removed', correlationId: request.id })
    }
    const del = await client.from(table).delete().eq('id', params.id).select('id')
    if (del.error) {
      if (del.error.message.includes('cannot be removed')) return reply.code(409).send({ error: 'cannot_remove_last_owner', correlationId: request.id })
      throw del.error
    }
    if (del.data.length === 0) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'membership.removed',
      entityType: table,
      entityId: params.id,
      metadata: { userId: membership.userId, role: membership.role, scope: query.scope },
    })
    return reply.code(204).send()
  })

}
