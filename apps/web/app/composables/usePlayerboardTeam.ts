import type { ScopeLevel } from '@vereinsfunk/contracts'

export interface PlayerboardLevel {
  scope: ScopeLevel
  scopeId: string
  label: string
  name: string
  permissionScope: { organizationId: string; departmentId?: string; teamId?: string }
}

// Paket 052, PR 3: die Mannschaft der PlayerBoard-Seiten (useModuleTeam) samt Rechten und den Ebenen
// fuer Kategorien und Einstellungen.
export async function usePlayerboardTeam() {
  const { teams, clubTeams, teamId, team, scope, organizationId, organization, organizationTimezone } = await useModuleTeam()
  // Rechte auf der gewaehlten Mannschaft -- Komfort, durchgesetzt wird in API und RLS.
  const permissionScope = computed(() =>
    team.value && organizationId.value ? { organizationId: organizationId.value, departmentId: team.value.departmentId, teamId: team.value.id } : null)
  const canManage = computed(() => (permissionScope.value ? useCan('training.manage', permissionScope.value) : false))

  // Ebenen fuer Kategorien und Einstellungen: Verein, Abteilung (aktive oder die der Mannschaft),
  // gewaehlte Mannschaft.
  const levels = computed<PlayerboardLevel[]>(() => {
    const membership = organization.value
    if (!membership) return []
    const result: PlayerboardLevel[] = [{
      scope: 'organization', scopeId: membership.organizationId, label: 'Verein', name: membership.organizationName,
      permissionScope: { organizationId: membership.organizationId },
    }]
    const departmentId = scope.value?.departmentId ?? team.value?.departmentId ?? null
    const department = membership.departments.find((item) => item.id === departmentId)
    if (department) {
      result.push({
        scope: 'department', scopeId: department.id, label: 'Abteilung', name: department.name,
        permissionScope: { organizationId: membership.organizationId, departmentId: department.id },
      })
    }
    if (team.value) {
      result.push({
        scope: 'team', scopeId: team.value.id, label: 'Mannschaft', name: team.value.name,
        permissionScope: { organizationId: membership.organizationId, departmentId: team.value.departmentId, teamId: team.value.id },
      })
    }
    return result
  })

  return { teams, clubTeams, teamId, team, organizationId, organizationTimezone, permissionScope, canManage, levels }
}
