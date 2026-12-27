import type { OccasionPostsQuery, OccasionPostsResponse } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { fetchAllRows, fetchAllRowsForIds, parseSupabaseData } from '../supabase.js'

const occasion = { fixture_id: z.uuid().nullable(), club_event_id: z.uuid().nullable() }
const SessionRowsSchema = z.array(z.object({ ...occasion, post_id: z.uuid() }))
const SubmissionRowsSchema = z.array(z.object({ ...occasion, posts: z.array(z.object({ id: z.uuid() })) }))

/**
 * Welche Beitraege zu welchem Spiel oder Termin gehoeren: aus /v1/submissions oder aus der Textwerkstatt.
 * Sitzungen der Textwerkstatt liest nur, wer sie selbst angelegt hat oder Beitraege bearbeiten darf. Die
 * Verbindung kommt deshalb ueber die Service Role; genannt werden nur Beitraege, die die Person lesen darf.
 */
export async function loadOccasionPosts(clients: { client: SupabaseClient; service: SupabaseClient }, { organizationId, occasionIds }: OccasionPostsQuery): Promise<OccasionPostsResponse> {
  const { client, service } = clients
  const anyOccasion = `fixture_id.in.(${occasionIds.join(',')}),club_event_id.in.(${occasionIds.join(',')})`
  const [sessions, submissions] = await Promise.all([
    fetchAllRows((from, to) => service.from('composition_sessions').select('fixture_id, club_event_id, post_id')
      .eq('organization_id', organizationId).not('post_id', 'is', null).or(anyOccasion).order('id').range(from, to)),
    fetchAllRows((from, to) => service.from('submissions').select('fixture_id, club_event_id, posts!posts_organization_id_submission_id_fkey(id)')
      .eq('organization_id', organizationId).or(anyOccasion).order('id').range(from, to)),
  ])
  const links = [
    ...parseSupabaseData(SessionRowsSchema, sessions),
    ...parseSupabaseData(SubmissionRowsSchema, submissions).flatMap(({ posts, ...row }) => posts.map((post) => ({ ...row, post_id: post.id }))),
  ]
  const readable = new Set((await fetchAllRowsForIds<{ id: string }>([...new Set(links.map((link) => link.post_id))], (batch, from, to) =>
    client.from('posts').select('id').eq('organization_id', organizationId).neq('status', 'cancelled').in('id', batch).order('id').range(from, to))).map((row) => row.id))
  const items = links.flatMap(({ fixture_id, club_event_id, post_id }) => {
    const occasionId = fixture_id ?? club_event_id
    return occasionId && readable.has(post_id) ? [{ occasionId, postId: post_id }] : []
  })
  return { items: [...new Map(items.map((item) => [`${item.occasionId}:${item.postId}`, item])).values()] }
}
