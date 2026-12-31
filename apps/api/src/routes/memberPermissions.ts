import {
  MembershipPermissionsSchema, ScopeLevelSchema, UpdateMembershipPermissionsRequestSchema, UuidSchema,
  type PermissionLock, type ScopeLevel,
} from '@vereinsfunk/contracts'
import {
  adminPermissions, canRemoveRole, grantedPermissions, hasPermission, permissionModule, permissions, rolePermissions,
  type Permission, type Role,
} from '@vereinsfunk/authorization'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { membershipTableFor } from '../apiMappers.js'
import { createMembershipLoader } from '../services/membership.js'
import { notExpiredFilter, parseSupabaseData } from '../supabase.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'

// Welche Rechte auf welcher Ebene etwas bewirken. Abrechnung haengt an der Rolle, das Admin-Paar
// hat einen eigenen Schalter.
const NOT_ASSIGNABLE: readonly Permission[] = ['billing.manage', ...adminPermissions]
const ONLY_AT: Readonly<Partial<Record<Permission, readonly ScopeLevel[]>>> = {
  'organization.manage': ['organization'],
  'department.manage': ['organization', 'department'],
  'integration.manage': ['organization', 'department'],
  // Kanaele gehoeren dem Verein oder einer Abteilung.
  'social_account.manage': ['organization', 'department'],
}

export function registerMemberPermissionRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, supabaseClients, moduleStatusProvider } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)
  const loadMembership = createMembershipLoader(context)
  const params = z.object({ scope: ScopeLevelSchema, membershipId: UuidSchema })

  app.get('/v1/memberships/:scope/:membershipId/permissions', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const { scope: level, membershipId } = params.parse(request.params)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const membership = await loadMembership(request, reply, client, level, membershipId, 'member.invite')
    if (!membership) return
    const { scope, scopeId, roles, grant, role, userId, isExpired } = membership

    const column = level === 'organization' ? 'organization_id' : level === 'department' ? 'department_id' : 'team_id'
    const [profile, own, modules] = await Promise.all([
      client.from('profiles').select('display_name').eq('id', userId).maybeSingle(),
      client.from(membershipTableFor(level)).select('id').eq(column, scopeId).eq('user_id', userId).neq('id', membershipId).or(notExpiredFilter()),
      moduleStatusProvider.modulesForScope(scope),
    ])
    if (profile.error) throw profile.error
    if (own.error) throw own.error

    const wholeLock: PermissionLock | null = isExpired ? 'expired' : role === 'organization_owner' ? 'owner' : canRemoveRole(roles, grant) ? null : 'foreign_rights'
    const lockFor = (changed: readonly Permission[]): PermissionLock | null => {
      if (wholeLock) return wholeLock
      const isModuleOff = changed.some((permission) => {
        const module = permissionModule[permission]
        return module !== 'core' && !modules.enabled.includes(module)
      })
      if (isModuleOff) return 'module_off'
      return changed.every((permission) => hasPermission(roles, permission)) ? null : 'not_held'
    }
    const held = grantedPermissions(grant)
    return reply.code(200).send(MembershipPermissionsSchema.parse({
      membershipId, scope: level, scopeId, userId,
      displayName: (profile.data?.display_name as string | undefined) ?? 'Unbekannt',
      role, added: membership.added, removed: membership.removed,
      otherAssignments: parseSupabaseData(z.array(z.object({ id: UuidSchema })), own.data).length > 0,
      admin: { on: adminPermissions.every((permission) => held.has(permission)), lockedBecause: lockFor(adminPermissions) },
      permissions: permissions
        // Ein schon gesetzter Zusatz oder Abzug bleibt sichtbar, sonst liesse er sich nicht zuruecknehmen.
        .filter((permission) => !NOT_ASSIGNABLE.includes(permission)
          && ((ONLY_AT[permission]?.includes(level) ?? true) || [...membership.added, ...membership.removed].includes(permission)))
        .map((permission) => ({
          permission, module: permissionModule[permission], inTemplate: rolePermissions[role].has(permission),
          on: held.has(permission), lockedBecause: lockFor([permission]),
        })),
    }))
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
    if (membership.isExpired || !canRemoveRole(roles, membership.grant) || !canRemoveRole(roles, target)) {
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
}
