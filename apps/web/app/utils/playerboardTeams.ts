import { selectableTeams } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

// Plan 063: die Mannschaften, in denen eine Person in PlayerBoard arbeiten kann. Gewaehlt wird sie
// oben als Arbeitsbereich; eine eigene Wahl merkt sich PlayerBoard nicht.

export interface PlayerboardTeamOption {
  id: string
  name: string
  departmentId: string
  departmentName: string
}

/** Die waehlbaren Mannschaften des Vereins; ohne passenden Verein bleibt die Liste leer. */
export function playerboardTeams(scopes: readonly SessionScope[], organizationId: string | null): PlayerboardTeamOption[] {
  const organization = scopes.find((item) => item.organizationId === organizationId)
  if (!organization) return []
  return organization.departments.flatMap((department) =>
    selectableTeams(organization, department).map((team) => ({ id: team.id, name: team.name, departmentId: department.id, departmentName: department.name })),
  )
}
