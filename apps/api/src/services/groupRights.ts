import { hasPermission, type Permission, type Grant } from '@vereinsfunk/authorization'
import type { SupabaseClient } from '@supabase/supabase-js'
import { permissionScopeKey, type PermissionScope, type RoleProvider } from '../auth.js'
import { fetchAllRows } from '../supabase.js'
import { resolveRolesForScopes, toPermissionScope } from './scopeAuthorization.js'

/** Wer Aufgaben in einer Gruppe sehen darf: wer sie dort vergeben oder entziehen darf. */
export const ACCESS_PERMISSIONS: readonly Permission[] = ['member.invite', 'member.remove']

export interface Group { departmentId: string | null; teamId: string | null }

/** Einladungen verwaltet member.invite; in der eigenen Mannschaft reicht fuer Spieler player.invite (specs/008). */
export function mayManageInvitation(permitted: GroupRights['permitted'], group: Group, role: string): boolean {
  const needed: Permission[] = group.teamId && role === 'player' ? ['member.invite', 'player.invite'] : ['member.invite']
  return permitted(group, needed).length > 0
}
export interface GroupRights {
  /** Der Verein selbst, jede Abteilung, jede Mannschaft. */
  groups: readonly Group[]
  scopeOf: (group: Group) => PermissionScope
  rolesAt: (group: Group) => readonly Grant[]
  /** Welche dieser Rechte die anfragende Person in der Gruppe hat. */
  permitted: (group: Group, permissions: readonly Permission[]) => Permission[]
}

/** Alle Gruppen eines Vereins und was die anfragende Person in jeder darf. Mit der Service Role, weil RLS fremde Gruppen verbirgt. */
export async function loadGroupRights(service: SupabaseClient, roleProvider: RoleProvider, auth: { userId: string; accessToken: string }, organizationId: string): Promise<GroupRights> {
  const [departments, teams] = await Promise.all([
    fetchAllRows<{ id: string }>((from, to) => service.from('departments').select('id').eq('organization_id', organizationId).order('id').range(from, to)),
    fetchAllRows<{ id: string; department_id: string }>((from, to) => service.from('teams').select('id, department_id').eq('organization_id', organizationId).order('id').range(from, to)),
  ])
  const groups: Group[] = [
    { departmentId: null, teamId: null },
    ...departments.map(({ id }) => ({ departmentId: id, teamId: null })),
    ...teams.map((team) => ({ departmentId: team.department_id, teamId: team.id })),
  ]
  const scopeOf = (group: Group) => toPermissionScope(organizationId, group.departmentId, group.teamId)
  const rolesByScope = await resolveRolesForScopes(roleProvider, auth, groups.map(scopeOf))
  const rolesAt = (group: Group) => rolesByScope.get(permissionScopeKey(scopeOf(group))) ?? []
  return { groups, scopeOf, rolesAt, permitted: (group, permissions) => permissions.filter((permission) => hasPermission(rolesAt(group), permission)) }
}
