import type { ScopeLevel } from '@vereinsfunk/contracts'
import { playerboardTeams } from '../utils/playerboardTeams'
import { fromScopeSelection } from './useScope'

export interface PlayerboardLevel {
  scope: ScopeLevel
  scopeId: string
  label: string
  name: string
  permissionScope: { organizationId: string; departmentId?: string; teamId?: string }
}

// Paket 052, PR 3; Plan 063: die Mannschaft, an der die PlayerBoard-Seiten arbeiten, ist der oben
// gewaehlte Arbeitsbereich. Wer hier eine Mannschaft setzt, schaltet oben um.
export async function usePlayerboardTeam() {
  // Beide Aufrufe vor dem ersten await (NUXT_E1001, siehe useScope()).
  const sessionPromise = useSession()
  const activeScopePromise = useActiveScope()
  const [session, { scope, organizationId, organization, organizationTimezone }] = await Promise.all([sessionPromise, activeScopePromise])

  // Alle waehlbaren des Vereins: fuer Links auf eine andere Mannschaft und den Vergleich.
  const clubTeams = computed(() => playerboardTeams(session.value?.scopes ?? [], organizationId.value))
  // Die zur Wahl stehen, wenn oben der Verein oder eine Abteilung steht.
  const teams = computed(() => clubTeams.value.filter((item) => !scope.value?.departmentId || item.departmentId === scope.value.departmentId))
  const teamId = computed<string | null>({
    get: () => scope.value?.teamId ?? null,
    set: (value) => {
      const next = value && organization.value ? fromScopeSelection(organization.value, `team:${value}`) : null
      if (next) scope.value = next
    },
  })
  const team = computed(() => clubTeams.value.find((item) => item.id === teamId.value) ?? null)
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
