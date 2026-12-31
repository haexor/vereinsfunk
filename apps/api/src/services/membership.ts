import { RoleSchema, UuidSchema, type ScopeLevel } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { membershipTableFor } from '../apiMappers.js'
import { GRANT_COLUMNS, toGrant } from '../grants.js'
import type { ApiRouteContext } from '../routes/context.js'
import { parseSupabaseData } from '../supabase.js'
import { toPermissionScope } from './scopeAuthorization.js'

// Jede Mitgliedschaftstabelle traegt nur die Scope-Spalten ihrer Ebene: organization_memberships
// hat weder department_id noch team_id, department_memberships kein team_id. Eine gemeinsame
// Spaltenliste liess PostgREST fuer Vereins- und Abteilungsmitgliedschaften mit 42703 scheitern.
const MEMBERSHIP_COLUMNS: Readonly<Record<ScopeLevel, string>> = {
  organization: `organization_id, user_id, expires_at, ${GRANT_COLUMNS}`,
  department: `organization_id, department_id, user_id, expires_at, ${GRANT_COLUMNS}`,
  team: `organization_id, department_id, team_id, user_id, expires_at, ${GRANT_COLUMNS}`,
}
const MembershipRowSchema = z.object({
  organization_id: UuidSchema,
  department_id: UuidSchema.nullish(),
  team_id: UuidSchema.nullish(),
  user_id: UuidSchema,
  role: RoleSchema,
  expires_at: z.string().nullish(),
  added_permissions: z.array(z.string()).optional(),
  removed_permissions: z.array(z.string()).optional(),
})

export function createMembershipLoader({ requirePermission, roleProvider }: ApiRouteContext) {
  /**
   * Laedt eine Mitgliedschaft der angefragten Ebene, prueft permission in ihrem Scope und liefert
   * zusaetzlich die Rollen des Anfragenden dort. Sendet 404 bzw. die Ablehnung von
   * requirePermission und liefert dann null.
   */
  return async function loadMembership(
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
    return { scope, scopeId, userId: row.user_id, role: row.role, grant: toGrant(row), added: row.added_permissions ?? [], removed: row.removed_permissions ?? [], isExpired: Boolean(row.expires_at) && Date.parse(row.expires_at!) <= Date.now(), roles }
  }
}
