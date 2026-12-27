import type { ComputedRef } from 'vue'
import { z } from 'zod'
import { CalendarEventSchema, CalendarFixtureSchema, type CalendarEventRow, type CalendarFixtureRow, type LinkedPost } from '../utils/clubCalendar'
import { postsByOccasion } from '../utils/occasionPosts'
import { CALENDAR_EVENT_COLUMNS, CALENDAR_FIXTURE_COLUMNS } from './useClubCalendar'

const FixtureDetailSchema = CalendarFixtureSchema.extend({ competition: z.string().nullable(), venue_address: z.string().nullable(), note: z.string().nullable(), source_id: z.uuid().nullable() })
const EventDetailSchema = CalendarEventSchema.extend({ description: z.string().nullable(), location_address: z.string().nullable(), registration_url: z.string().nullable(), source_id: z.uuid().nullable() })
export type FixtureDetail = CalendarFixtureRow & z.infer<typeof FixtureDetailSchema>
export type EventDetail = CalendarEventRow & z.infer<typeof EventDetailSchema>
export type ClubOccasion = { kind: 'spiel'; row: FixtureDetail; hasAnalysis: boolean } | { kind: 'termin'; row: EventDetail; hasAnalysis: false }

/** Ein Spiel oder Termin des gewaehlten Vereins samt seinen Beitraegen; null, wenn es ihn hier nicht gibt. */
export function useClubOccasion(kind: 'spiel' | 'termin', id: string, organizationId: ComputedRef<string | null>, withPosts: ComputedRef<boolean>) {
  const api = useApiClient()
  const occasion = ref<ClubOccasion | null>(null)
  const posts = ref<LinkedPost[]>([])
  const loading = ref(true)
  const failed = ref(false)

  async function fetchOccasion(club: string): Promise<ClubOccasion | null> {
    const supabase = useSupabaseClient()
    if (kind === 'termin') {
      const { data } = await supabase.from('club_events').select(`${CALENDAR_EVENT_COLUMNS}, description, location_address, registration_url, source_id`).eq('organization_id', club).eq('id', id).maybeSingle().throwOnError()
      return data ? { kind, row: EventDetailSchema.parse(data), hasAnalysis: false } : null
    }
    const { data } = await supabase.from('fixtures').select(`${CALENDAR_FIXTURE_COLUMNS}, competition, venue_address, note, source_id`).eq('organization_id', club).eq('id', id).maybeSingle().throwOnError()
    if (!data) return null
    const row = FixtureDetailSchema.parse(data)
    // Schlaegt nur diese Abfrage fehl, fehlt der Knopf, nicht das Spiel.
    const analysis = row.team_id ? await supabase.from('playerboard_veo_matches').select('fixture_id').eq('fixture_id', id).eq('team_id', row.team_id).limit(1) : { data: [] }
    return { kind, row, hasAnalysis: Boolean(analysis.data?.length) }
  }

  const { ready } = useScopedLoad(() => `${organizationId.value}:${withPosts.value}`, async (_key, isLatest) => {
    if (import.meta.server) return
    occasion.value = null
    posts.value = []
    failed.value = false
    const club = organizationId.value
    if (!club) { loading.value = false; return }
    loading.value = true
    try {
      const [found, linked] = await Promise.all([
        fetchOccasion(club),
        withPosts.value ? postsByOccasion(api, useSupabaseClient(), club, [id]) : new Map<string, LinkedPost[]>(),
      ])
      if (!isLatest()) return
      occasion.value = found
      posts.value = linked.get(id) ?? []
    } catch {
      if (isLatest()) failed.value = true
    } finally {
      if (isLatest()) loading.value = false
    }
  })

  return { occasion, posts, loading, failed, ready }
}
