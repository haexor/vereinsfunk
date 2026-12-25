import { buildDashboardWeek, type DashboardWeekDay } from '../utils/dashboardWeek'
import type { ActiveScopeContext } from './useActiveScope'

/** Kennzahlen und Wochenplan der Beitraege in der gewaehlten Gruppe. */
export function usePostsOverview({ organizationId, departmentId, teamId, organizationTimezone }: ActiveScopeContext) {
  const stats = ref<{ published: number; openApprovals: number; scheduledNext7Days: number } | null>(null)
  const weekDays = ref<DashboardWeekDay[]>([])
  const failed = ref(false)

  const { ready } = useScopedLoad(
    () => `${organizationId.value}:${departmentId.value}:${teamId.value}`,
    async (_key, isLatest) => {
      if (import.meta.server) return
      stats.value = null
      weekDays.value = []
      failed.value = false
      const organization = organizationId.value
      if (!organization) return
      const department = departmentId.value
      const team = teamId.value
      const supabase = useSupabaseClient()

      // Gezaehlt in der Datenbank statt aus geladenen Zeilen: PostgREST liefert hoechstens 1000.
      const countPosts = () => {
        let query = supabase
          .from('posts')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organization)
        if (department) query = query.eq('department_id', department)
        return team ? query.eq('team_id', team) : query
      }
      const now = Date.now()
      const daysFromNow = (days: number) => new Date(now + days * 24 * 60 * 60 * 1000).toISOString()

      // Der Wochenplan zeigt Montag bis Sonntag in der Zeitzone des Vereins. Acht Tage in beide
      // Richtungen decken jede Lage dieser Woche ab, buildDashboardWeek waehlt die Tage aus.
      let weekQuery = supabase
        .from('posts')
        .select('id, scheduled_for')
        .eq('organization_id', organization)
        .gte('scheduled_for', daysFromNow(-8))
        .lte('scheduled_for', daysFromNow(8))
      if (department) weekQuery = weekQuery.eq('department_id', department)
      if (team) weekQuery = weekQuery.eq('team_id', team)

      const [published, openApprovals, scheduled, week] = await Promise.all([
        countPosts().eq('status', 'published'),
        // approval_requests kennt keinen Status und keine Abteilung: gezaehlt wurden dort auch laengst
        // entschiedene Anfragen des ganzen Vereins. Offen ist, was im gewaehlten Bereich auf eine
        // Freigabe wartet.
        countPosts().eq('status', 'awaiting_approval'),
        countPosts().gte('scheduled_for', daysFromNow(0)).lte('scheduled_for', daysFromNow(7)),
        weekQuery,
      ])
      if (!isLatest()) return
      if (published.error || openApprovals.error || scheduled.error || week.error) {
        failed.value = true
        return
      }
      stats.value = {
        published: published.count ?? 0,
        openApprovals: openApprovals.count ?? 0,
        scheduledNext7Days: scheduled.count ?? 0,
      }
      weekDays.value = buildDashboardWeek(organizationTimezone.value, week.data ?? [])
    },
  )

  return { stats, weekDays, failed, ready }
}
