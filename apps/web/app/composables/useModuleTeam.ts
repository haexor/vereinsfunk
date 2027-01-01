import type { Permission } from '@vereinsfunk/authorization'
import { moduleTeams } from '../utils/moduleTeams'
import { WORKSPACE_PERMISSIONS, fromScopeSelection } from './useScope'

// Plan 063: die Mannschaft, an der die Seiten eines Moduls arbeiten, ist der oben gewaehlte
// Arbeitsbereich. Wer hier eine Mannschaft setzt, schaltet oben um.
export async function useModuleTeam(permission?: Permission | readonly Permission[]) {
  // Beide Aufrufe vor dem ersten await (NUXT_E1001, siehe useScope()).
  const sessionPromise = useSession()
  const activeScopePromise = useActiveScope()
  const [session, { scope, organizationId, organization, organizationTimezone }] = await Promise.all([sessionPromise, activeScopePromise])

  // Mehrere Rechte: eines genuegt.
  const wanted = permission === undefined ? null : [permission].flat()
  // Alle waehlbaren des Vereins: fuer Links auf eine andere Mannschaft und den Vergleich.
  const clubTeams = computed(() => moduleTeams(session.value?.scopes ?? [], organizationId.value, wanted ? WORKSPACE_PERMISSIONS : undefined)
    .filter((item) => !wanted || wanted.some((entry) => useCan(entry, { organizationId: organizationId.value!, departmentId: item.departmentId, teamId: item.id }))))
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

  return { teams, clubTeams, teamId, team, scope, organizationId, organization, organizationTimezone }
}
