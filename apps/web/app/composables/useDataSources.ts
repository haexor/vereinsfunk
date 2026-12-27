import { IntegrationSourceSchema, type IntegrationSource } from '@vereinsfunk/contracts'
import type { Permission } from '@vereinsfunk/authorization'

/** Die Quellen des Vereins, die die Person sehen darf, und was sie dort verwalten darf. */
export async function useDataSources() {
  const api = useApiClient()
  const { organizationId, organization, organizationTimezone } = await useActiveScope()
  const can = (permission: Permission, departmentId?: string) =>
    useCan(permission, { organizationId: organizationId.value ?? '', departmentId })

  const canManage = computed(() => can('integration.manage')
    || (organization.value?.departments ?? []).some((department) => can('integration.manage', department.id)))

  const sources = ref<IntegrationSource[]>([])
  const loading = ref(true)
  const loadError = ref('')
  let loadedFor: string | null = null
  const { reload, ready } = useScopedLoad(() => organizationId.value, async (id, isLatest) => {
    loadError.value = ''
    // Beim Vereinswechsel nichts Altes stehen lassen; beim Neuladen bleibt die Seite ruhig.
    if (id !== loadedFor) sources.value = []
    loadedFor = id
    if (!id) { loading.value = false; return }
    loading.value = true
    try {
      const loaded = await api.request(`/v1/organizations/${id}/integration-sources`, {}, IntegrationSourceSchema.array())
      if (isLatest()) sources.value = loaded
    } catch {
      if (!isLatest()) return
      sources.value = []
      loadError.value = 'Die Quellen konnten nicht geladen werden.'
    } finally {
      if (isLatest()) loading.value = false
    }
  })
  await ready

  return { api, organizationId, organization, organizationTimezone, can, canManage, sources, loading, loadError, reload }
}
