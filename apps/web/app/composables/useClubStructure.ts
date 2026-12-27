import { effectScope } from 'vue'
import { GroupSizesResponseSchema, PolicySettingSchema } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { buildClubGroups, type ClubGroup } from '../utils/clubStructure'

const DepartmentRowSchema = z.object({ id: z.string(), name: z.string(), archived_at: z.string().nullable() })
const TeamRowSchema = z.object({ id: z.string(), name: z.string(), department_id: z.string(), archived_at: z.string().nullable() })

/** Gliederung des gewaehlten Vereins, soweit die Person sie sehen darf. */
export async function useClubStructure() {
  // Vor dem ersten await, siehe useActiveScope().
  const api = useApiClient()
  const supabase = useSupabaseClient()
  // Eigener Scope, damit die Watcher mit der Seite enden; warum, steht in useChannels().
  const lifetime = effectScope()
  const scope = await useActiveScope()
  const owner = lifetime.active ? lifetime : effectScope(true)
  const { ready, ...state } = owner.run(() => createClubStructure(api, supabase, scope))!
  if (owner !== lifetime) owner.stop()
  await ready
  return state
}

function createClubStructure(api: ReturnType<typeof useApiClient>, supabase: ReturnType<typeof useSupabaseClient>, { organizationId, organization }: Awaited<ReturnType<typeof useActiveScope>>) {
  const groups = ref<ClubGroup[]>([])
  const loading = ref(true)
  const loadError = ref('')

  watch(organizationId, () => { groups.value = [] })
  const { ready, reload } = useScopedLoad(() => organizationId.value, async (id, isLatest) => {
    loadError.value = ''
    const club = organization.value
    if (!id || !club) { loading.value = false; return }
    loading.value = true
    try {
      const [departments, teams, settings, { sizes }] = await Promise.all([
        supabase.from('departments').select('id, name, archived_at').eq('organization_id', id).order('name').throwOnError(),
        supabase.from('teams').select('id, name, department_id, archived_at').eq('organization_id', id).order('name').throwOnError(),
        api.request(`/v1/organizations/${id}/policy-settings`, {}, PolicySettingSchema.array()),
        // Ohne die Zahlen bleibt die Seite benutzbar.
        api.request(`/v1/organizations/${id}/group-sizes`, {}, GroupSizesResponseSchema).catch(() => ({ sizes: [] })),
      ])
      if (!isLatest()) return
      groups.value = buildClubGroups({ organization: club, departments: DepartmentRowSchema.array().parse(departments.data), teams: TeamRowSchema.array().parse(teams.data), settings, sizes })
    } catch {
      if (isLatest()) loadError.value = 'Die Abteilungen konnten nicht geladen werden. Bitte lade die Seite neu.'
    } finally {
      if (isLatest()) loading.value = false
    }
  })

  // Abteilungen und Mannschaften stehen auch in der Sitzung (Gruppenwahl oben, Gruppen beim Vergeben von Aufgaben).
  async function refresh() {
    // Die Aenderung ist schon gespeichert; ein Fehler hier darf nicht als ihr Fehlschlag erscheinen.
    await refreshSession().catch(() => undefined)
    await reload()
  }

  return { ready, organizationId, organization, groups, loading, loadError, reload, refresh }
}
