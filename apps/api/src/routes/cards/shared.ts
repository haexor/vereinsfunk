import { hasPermission } from '@vereinsfunk/authorization'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PermissionScope } from '../../auth.js'
import { hasLeft, isInTeam } from '../../services/personGroups.js'
import type { ApiRouteContext } from '../context.js'

export type TeamScope = Required<PermissionScope>

/**
 * Zugang zu den Karten einer Mannschaft. Wer sie nicht ansehen darf, erfaehrt nicht, ob es sie gibt: 404
 * statt 403. Sendet die Ablehnung selbst und liefert dann null.
 */
export async function requireCardAccess(
  context: ApiRouteContext, request: FastifyRequest, reply: FastifyReply, scope: TeamScope | null, permission: 'card.view' | 'card.manage',
): Promise<{ scope: TeamScope; canManage: boolean } | null> {
  const roles = scope ? await context.roleProvider.rolesForScope(request.auth!, scope) : []
  if (!scope || !(hasPermission(roles, 'card.view') || hasPermission(roles, 'card.manage'))) {
    reply.code(404).send({ error: 'not_found', correlationId: request.id })
    return null
  }
  // Prueft zusaetzlich, ob das Modul in der Mannschaft aktiv ist.
  const canManage = hasPermission(roles, 'card.manage')
  if (!(await context.requirePermission(request, reply, permission === 'card.view' && canManage ? 'card.manage' : permission, scope))) return null
  return { scope, canManage }
}

/** Karten gibt es nur fuer Personen, die der Mannschaft zugeordnet und nicht ausgetreten sind (specs/010). */
export async function membershipProblem(service: SupabaseClient, personId: string, teamId: string): Promise<'person_not_in_team' | 'person_left' | null> {
  if (!(await isInTeam(service, personId, teamId))) return 'person_not_in_team'
  return (await hasLeft(service, personId)) ? 'person_left' : null
}
