import type { Permission } from '@vereinsfunk/authorization'
import { selectableTeams } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

// Plan 063: die Mannschaften, in denen eine Person in einem Modul arbeiten kann. Gewaehlt wird sie
// oben als Arbeitsbereich; eine eigene Wahl merken sich die Module nicht.

export interface ModuleTeamOption {
  id: string
  name: string
  departmentId: string
  departmentName: string
}

/** Die waehlbaren Mannschaften des Vereins, von sich aus die des PlayerBoards; ohne passenden Verein bleibt die Liste leer. */
export function moduleTeams(scopes: readonly SessionScope[], organizationId: string | null, permissions: readonly Permission[] = ['training.view', 'training.manage', 'playerboard.manage']): ModuleTeamOption[] {
  const organization = scopes.find((item) => item.organizationId === organizationId)
  if (!organization) return []
  return organization.departments.flatMap((department) =>
    selectableTeams(organization, department, permissions).map((team) => ({ id: team.id, name: team.name, departmentId: department.id, departmentName: department.name })),
  )
}
