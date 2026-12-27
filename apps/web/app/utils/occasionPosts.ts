import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { LinkedPostSchema, type LinkedPost } from './clubCalendar'

/**
 * Zu welchen Terminen es schon einen Beitrag gibt: aus /v1/submissions oder aus der Textwerkstatt (eine
 * Sitzung mit uebernommenem Kandidaten, also mit post_id). null, wenn es sich nicht feststellen liess.
 */
export async function idsWithPost(supabase: SupabaseClient, organizationId: string, column: 'fixture_id' | 'club_event_id', ids: string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set()
  const [submissions, sessions] = await Promise.all([
    supabase.from('submissions').select(column).eq('organization_id', organizationId).in(column, ids),
    supabase.from('composition_sessions').select(column).eq('organization_id', organizationId).not('post_id', 'is', null).in(column, ids),
  ])
  if (submissions.error || sessions.error) return null
  return new Set([...(submissions.data ?? []), ...(sessions.data ?? [])].map((row) => (row as Record<string, string>)[column]!))
}

export type OccasionColumn = 'fixture_id' | 'club_event_id'
export const LINKED_POST_COLUMNS = 'id, status, scheduled_for, version:post_versions!posts_current_version_fk(title)'
// Die Ids stehen in der Adresse der Abfrage, die nicht beliebig lang sein darf.
const IDS_PER_QUERY = 100

const PostRowSchema = z.object({ id: z.unknown(), status: z.unknown(), scheduled_for: z.unknown(), version: z.object({ title: z.string() }).nullable() })
export function linkedPost(row: unknown): LinkedPost {
  const { version, ...post } = PostRowSchema.parse(row)
  return LinkedPostSchema.parse({ ...post, title: version?.title ?? '' })
}

/** Die lesbaren Beitraege je Spiel oder Termin, aus denselben zwei Quellen wie idsWithPost(). */
export async function postsByOccasion(supabase: SupabaseClient, organizationId: string, column: OccasionColumn, ids: readonly string[]): Promise<Map<string, LinkedPost[]>> {
  const found = new Map<string, Map<string, LinkedPost>>()
  for (let start = 0; start < ids.length; start += IDS_PER_QUERY) {
    const batch = ids.slice(start, start + IDS_PER_QUERY)
    const [submissions, sessions] = await Promise.all([
      supabase.from('submissions').select(`${column}, posts!posts_organization_id_submission_id_fkey(${LINKED_POST_COLUMNS})`).eq('organization_id', organizationId).in(column, batch).throwOnError(),
      supabase.from('composition_sessions').select(`${column}, posts!composition_sessions_organization_id_post_id_fkey(${LINKED_POST_COLUMNS})`).eq('organization_id', organizationId).not('post_id', 'is', null).in(column, batch).throwOnError(),
    ])
    for (const row of [...submissions.data, ...sessions.data] as unknown as Record<string, unknown>[]) {
      const id = row[column] as string
      // Einreichungen haben eine Liste, Sitzungen hoechstens einen Beitrag. null: fuer die Person nicht lesbar.
      const posts = [row.posts].flat().filter(Boolean).map(linkedPost)
      found.set(id, new Map([...(found.get(id) ?? []), ...posts.map((post) => [post.id, post] as const)]))
    }
  }
  return new Map([...found].map(([id, posts]) => [id, [...posts.values()]]))
}
