import { hasPermission } from '@vereinsfunk/authorization'
import { AssignedApprovalStageSchema, OnboardingStateSchema, type OnboardingStep } from '@vereinsfunk/contracts'
import type { Ref } from 'vue'
import { ApiRequestError } from '../utils/apiClient'
import { approvalTask, setupTasks, sortTasks, type StartTask } from '../utils/startPage'
import type { SessionScope, SessionState } from './useSession'

/** Offene Aufgaben der Person aus allen ihren Vereinen, unabhaengig von der gewaehlten Gruppe. */
export function useStartTasks(session: Ref<SessionState | null>) {
  const api = useApiClient()
  const tasks = ref<StartTask[]>([])
  const loading = ref(true)
  // Mindestens eine Quelle fehlt: die Liste ist dann unvollstaendig, nicht "erledigt".
  const failed = ref(false)

  async function approvals(organization: SessionScope): Promise<StartTask[]> {
    const stages = await api.request('/v1/approval-stages/mine', { query: { organizationId: organization.organizationId } }, AssignedApprovalStageSchema.array())
    return stages.map((stage) => approvalTask(organization, stage))
  }

  async function completedSteps(organizationId: string): Promise<readonly OnboardingStep[]> {
    try {
      return (await api.request('/v1/onboarding', { query: { organizationId } }, OnboardingStateSchema)).completedSteps
    } catch (error) {
      // Vereine ohne gespeicherten Einrichtungsstand.
      if (error instanceof ApiRequestError && error.statusCode === 404) return []
      throw error
    }
  }

  async function setup(organization: SessionScope): Promise<StartTask[]> {
    if (!hasPermission(organization.organizationRoles, 'organization.manage')) return []
    const { organizationId } = organization
    const supabase = useSupabaseClient()
    const [brand, profile, steps] = await Promise.all([
      supabase.from('organization_brand_profiles').select('logo_asset_id').eq('organization_id', organizationId).maybeSingle(),
      supabase.from('organization_profiles').select('responsible_person_profile_id').eq('organization_id', organizationId).maybeSingle(),
      completedSteps(organizationId),
    ])
    const error = brand.error ?? profile.error
    if (error) throw error
    return setupTasks(organization, {
      hasLogo: Boolean(brand.data?.logo_asset_id),
      hasResponsiblePerson: Boolean(profile.data?.responsible_person_profile_id),
      completedSteps: steps,
    })
  }

  const { ready } = useScopedLoad(
    () => (session.value?.scopes ?? []).map((item) => item.organizationId).join(),
    async (_key, isLatest) => {
      if (import.meta.server) return
      loading.value = true
      const organizations = session.value?.scopes ?? []
      const results = await Promise.allSettled([...organizations.map(approvals), ...organizations.map(setup)])
      if (!isLatest()) return
      tasks.value = sortTasks(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))
      failed.value = results.some((result) => result.status === 'rejected')
      loading.value = false
    },
  )

  return { tasks, loading, failed, ready }
}
