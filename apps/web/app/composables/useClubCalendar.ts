import type { ComputedRef, Ref } from 'vue'
import { z } from 'zod'
import { CalendarEventSchema, CalendarFixtureSchema, eventEntry, fixtureEntry, monthRange, postEntry, type CalendarEntry, type LinkedPost } from '../utils/clubCalendar'
import { clubGroupName } from '../utils/peopleList'
import { LINKED_POST_COLUMNS, linkedPost, postsByOccasion } from '../utils/occasionPosts'
import type { ActiveScopeContext } from './useActiveScope'

export const CALENDAR_FIXTURE_COLUMNS = 'id, department_id, team_id, opponent_name, own_team_label, kickoff_at, kickoff_time_confirmed, venue_name, is_home, status, home_score, away_score'
export const CALENDAR_EVENT_COLUMNS = 'id, department_id, team_id, title, starts_at, ends_at, all_day, location_name, status'
// PostgREST liefert hoechstens so viele Zeilen je Abfrage.
const PAGE = 1000

async function allRows(page: (from: number, to: number) => PromiseLike<{ data: unknown }>): Promise<unknown[]> {
  const rows: unknown[] = []
  for (;;) {
    const data = z.array(z.unknown()).parse((await page(rows.length, rows.length + PAGE - 1)).data)
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

/** Spiele, Termine und geplante Beitraege eines Monats fuer die gewaehlte Gruppe. */
export function useClubCalendar({ organizationId, departmentId, teamId, organization, organizationTimezone }: ActiveScopeContext, month: Readonly<Ref<string>>, withPosts: ComputedRef<boolean>) {
  const api = useApiClient()
  const entries = ref<CalendarEntry[]>([])
  const undated = ref<CalendarEntry[]>([])
  const loading = ref(true)
  const failed = ref(false)

  const chosenId = computed(() => teamId.value ?? departmentId.value)
  const groupName = (row: { department_id: string | null; team_id: string | null }) => clubGroupName(organization.value, row.team_id ?? row.department_id)

  async function fetchMonth(club: string) {
    const supabase = useSupabaseClient()
    const department = departmentId.value
    const team = teamId.value
    const timeZone = organizationTimezone.value
    const { from, to } = monthRange(month.value, timeZone)

    const fixtures = () => {
      let query = supabase.from('fixtures').select(CALENDAR_FIXTURE_COLUMNS).eq('organization_id', club)
      if (department) query = query.eq('department_id', department)
      if (team) query = query.eq('team_id', team)
      return query
    }
    const events = () => {
      let query = supabase.from('club_events').select(CALENDAR_EVENT_COLUMNS).eq('organization_id', club)
        .lt('starts_at', to).or(`starts_at.gte.${from},ends_at.gt.${from}`)
      // Termine des Vereins und der Abteilung gehen auch die Gruppen darunter etwas an.
      if (department) query = query.or(`department_id.eq.${department},department_id.is.null`)
      if (team) query = query.or(`team_id.eq.${team},team_id.is.null`)
      return query
    }
    const posts = () => {
      let query = supabase.from('posts').select(LINKED_POST_COLUMNS).eq('organization_id', club).gte('scheduled_for', from).lt('scheduled_for', to)
      if (department) query = query.eq('department_id', department)
      if (team) query = query.eq('team_id', team)
      return query
    }
    const [dated, open, clubEvents, planned] = await Promise.all([
      allRows((start, end) => fixtures().gte('kickoff_at', from).lt('kickoff_at', to).order('kickoff_at').order('id').range(start, end).throwOnError()),
      allRows((start, end) => fixtures().is('kickoff_at', null).in('status', ['scheduled', 'postponed', 'unknown', 'cancelled']).order('id').range(start, end).throwOnError()),
      allRows((start, end) => events().order('starts_at').order('id').range(start, end).throwOnError()),
      withPosts.value ? allRows((start, end) => posts().order('scheduled_for').order('id').range(start, end).throwOnError()) : [],
    ])
    const fixtureRows = z.array(CalendarFixtureSchema).parse([...dated, ...open])
    const eventRows = z.array(CalendarEventSchema).parse(clubEvents)
    const linked = withPosts.value
      ? await postsByOccasion(api, supabase, club, [...fixtureRows, ...eventRows].map((row) => row.id))
      : new Map<string, LinkedPost[]>()

    const occasions = [
      ...fixtureRows.map((row) => fixtureEntry(row, { timeZone, posts: linked.get(row.id) ?? [], groupName: row.team_id && groupName(row) })),
      ...eventRows.map((row) => eventEntry(row, { timeZone, posts: linked.get(row.id) ?? [],
        // Die oben gewaehlte Gruppe wird nicht noch einmal genannt.
        groupName: (row.team_id ?? row.department_id) === chosenId.value ? null : groupName(row) })),
    ]
    // Beim Spiel mit Ergebnis steht das Ergebnis, nicht der Beitrag: Der behaelt dann seine eigene Zeile.
    const occasionOfPost = new Map(occasions.flatMap(({ id, day, lastDay, isResult }) =>
      day && lastDay && !isResult ? (linked.get(id) ?? []).map((post) => [post.id, { day, lastDay }] as const) : []))
    return [...occasions, ...planned.map(linkedPost).map((post) => postEntry(post, { timeZone, occasion: occasionOfPost.get(post.id) ?? null }))]
  }

  const { ready } = useScopedLoad(
    () => `${organizationId.value}:${departmentId.value}:${teamId.value}:${month.value}:${withPosts.value}`,
    async (_key, isLatest) => {
      if (import.meta.server) return
      entries.value = []
      undated.value = []
      failed.value = false
      if (!organizationId.value) { loading.value = false; return }
      loading.value = true
      try {
        const loaded = await fetchMonth(organizationId.value)
        if (!isLatest()) return
        entries.value = loaded.filter((entry) => entry.day)
        undated.value = loaded.filter((entry) => !entry.day)
      } catch {
        if (isLatest()) failed.value = true
      } finally {
        if (isLatest()) loading.value = false
      }
    },
  )

  return { entries, undated, loading, failed, ready }
}
