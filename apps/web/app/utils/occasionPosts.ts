import { OccasionPostsResponseSchema, PostPublicationStatusSchema } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { createApiClient } from './apiClient'
import { LinkedPostSchema, type LinkedPost } from './clubCalendar'

type ApiClient = ReturnType<typeof createApiClient>

export const LINKED_POST_COLUMNS = 'id, status, scheduled_for, version:post_versions!posts_current_version_fk(title, publications(status))'
// Die Ids stehen in der Adresse der Abfrage, die nicht beliebig lang sein darf.
const IDS_PER_QUERY = 100
const batches = (ids: readonly string[]) => Array.from({ length: Math.ceil(ids.length / IDS_PER_QUERY) }, (_, index) => ids.slice(index * IDS_PER_QUERY, (index + 1) * IDS_PER_QUERY))

const PostRowSchema = z.object({
  id: z.unknown(), status: z.unknown(), scheduled_for: z.unknown(),
  version: z.object({ title: z.string(), publications: z.array(z.object({ status: PostPublicationStatusSchema })) }).nullable(),
})
export function linkedPost(row: unknown): LinkedPost {
  const { version, ...post } = PostRowSchema.parse(row)
  return LinkedPostSchema.parse({ ...post, title: version?.title ?? '', publications: version?.publications.map((item) => item.status) ?? [] })
}

/** Zu welchen Spielen und Terminen es schon Beitraege gibt, die die Person lesen darf. */
export async function occasionPostIds(api: ApiClient, organizationId: string, occasionIds: readonly string[]): Promise<Map<string, string[]>> {
  const answers = await Promise.all(batches(occasionIds).map((batch) =>
    api.request('/v1/occasion-posts', { query: { organizationId, occasionIds: batch.join(',') } }, OccasionPostsResponseSchema)))
  const found = new Map<string, string[]>()
  for (const { occasionId, postId } of answers.flatMap(({ items }) => items)) found.set(occasionId, [...(found.get(occasionId) ?? []), postId])
  return found
}

/** Dieselben Beitraege mit Titel und Stand. */
export async function postsByOccasion(api: ApiClient, supabase: SupabaseClient, organizationId: string, occasionIds: readonly string[]): Promise<Map<string, LinkedPost[]>> {
  const idsByOccasion = await occasionPostIds(api, organizationId, occasionIds)
  const rows = await Promise.all(batches([...new Set([...idsByOccasion.values()].flat())]).map((batch) =>
    supabase.from('posts').select(LINKED_POST_COLUMNS).eq('organization_id', organizationId).in('id', batch).throwOnError()))
  const posts = new Map(rows.flatMap(({ data }) => data as unknown[]).map(linkedPost).map((post) => [post.id, post]))
  return new Map([...idsByOccasion].map(([occasionId, ids]) => [occasionId, ids.flatMap((id) => posts.get(id) ?? [])]))
}
