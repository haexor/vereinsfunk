import { z } from 'zod'
import { localDateKey, startOfDayIso } from '../utils/memberDates'
import {
  PlayedFixtureSchema, UPCOMING_LIMIT, upcomingDates, UpcomingEventSchema, UpcomingFixtureSchema,
  type PlayedFixture, type UpcomingDate,
} from '../utils/startPage'
import type { ActiveScopeContext } from './useActiveScope'

const RECENT_LIMIT = 3

/** Letztes Spiel und naechste Termine der gewaehlten Gruppe. */
export function useStartSchedule({ organizationId, departmentId, teamId, organizationTimezone }: ActiveScopeContext) {
  // Das letzte Spiel zuerst; die weiteren braucht das Erstellen eines Beitrags.
  const recentMatches = ref<PlayedFixture[]>([])
  const lastMatch = computed(() => recentMatches.value[0] ?? null)
  // Gibt es zum letzten Spiel eine Veo-Auswertung? Ohne sie hat ein Spiel keine eigene Seite.
  const hasAnalysis = ref(false)
  const dates = ref<UpcomingDate[]>([])
  const loading = ref(true)
  const failed = ref(false)

  async function fetchSchedule(organization: string) {
    const supabase = useSupabaseClient()
    const department = departmentId.value
    const team = teamId.value
    const now = new Date().toISOString()
    // Ohne Uhrzeit steht Mitternacht in der Zeile; solche Termine gelten den ganzen Tag.
    const today = startOfDayIso(localDateKey(new Date(), organizationTimezone.value), organizationTimezone.value)

    let upcoming = supabase
      .from('fixtures')
      .select('id, department_id, team_id, opponent_name, own_team_label, kickoff_at, kickoff_time_confirmed, venue_name, is_home')
      .eq('organization_id', organization).in('status', ['scheduled', 'unknown']).or(`kickoff_at.gte.${now},and(kickoff_time_confirmed.eq.false,kickoff_at.eq.${today})`)
    let played = supabase
      .from('fixtures')
      .select('id, department_id, team_id, opponent_name, own_team_label, kickoff_at, is_home, home_score, away_score')
      .eq('organization_id', organization).eq('status', 'played').lte('kickoff_at', now)
      // Ohne Heim oder Auswaerts ist offen, welches Ergebnis das eigene ist.
      .not('is_home', 'is', null)
    let events = supabase
      .from('club_events')
      .select('id, department_id, team_id, title, starts_at, all_day, location_name')
      .eq('organization_id', organization).eq('status', 'scheduled').or(`starts_at.gte.${now},and(all_day.eq.true,starts_at.gte.${today})`)
    if (department) {
      upcoming = upcoming.eq('department_id', department)
      played = played.eq('department_id', department)
      // Wie im Kalender: Termine des ganzen Vereins gehen auch die Abteilung etwas an.
      events = events.or(`department_id.eq.${department},department_id.is.null`)
    }
    if (team) {
      upcoming = upcoming.eq('team_id', team)
      played = played.eq('team_id', team)
      events = events.or(`team_id.eq.${team},team_id.is.null`)
    }

    const results = await Promise.all([
      upcoming.order('kickoff_at').limit(UPCOMING_LIMIT),
      played.order('kickoff_at', { ascending: false }).limit(RECENT_LIMIT),
      events.order('starts_at').limit(UPCOMING_LIMIT),
    ])
    const error = results.find((result) => result.error)?.error
    if (error) throw error
    const [fixtureRows, playedRows, eventRows] = results
    const recentMatches = z.array(PlayedFixtureSchema).parse(playedRows.data)
    const lastMatch = recentMatches[0]
    const recordings = lastMatch?.team_id
      ? await supabase.from('playerboard_veo_matches').select('fixture_id').eq('fixture_id', lastMatch.id).eq('team_id', lastMatch.team_id).limit(1)
      : { data: [] }
    return {
      recentMatches,
      // Schlaegt nur diese Abfrage fehl, fehlt der Knopf, nicht der Spielplan.
      hasAnalysis: Boolean(recordings.data?.length),
      dates: upcomingDates({
        fixtures: z.array(UpcomingFixtureSchema).parse(fixtureRows.data),
        events: z.array(UpcomingEventSchema).parse(eventRows.data),
      }, organizationTimezone.value),
    }
  }

  const { ready } = useScopedLoad(
    () => `${organizationId.value}:${departmentId.value}:${teamId.value}`,
    async (_key, isLatest) => {
      if (import.meta.server || !organizationId.value) return
      loading.value = true
      failed.value = false
      recentMatches.value = []
      hasAnalysis.value = false
      dates.value = []
      try {
        const schedule = await fetchSchedule(organizationId.value)
        if (!isLatest()) return
        recentMatches.value = schedule.recentMatches
        hasAnalysis.value = schedule.hasAnalysis
        dates.value = schedule.dates
      } catch {
        if (isLatest()) failed.value = true
      } finally {
        if (isLatest()) loading.value = false
      }
    },
  )

  return { lastMatch, recentMatches, hasAnalysis, dates, loading, failed, ready }
}
