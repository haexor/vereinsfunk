import { PostListResponseSchema, type PostListQuery, type PostListResponse } from '@vereinsfunk/contracts'
import type { FastifyBaseLogger } from 'fastify'
import { fetchAllRows } from '../supabase.js'
import { signedPostMedia } from './postMedia.js'
import { POST_COLUMNS, loadPostStates, type PostClients, type PostRow } from './postStates.js'

const DONE_STATUSES = ['published', 'cancelled']
const DONE_PAGE_SIZE = 20

/**
 * Beitraege einer Gruppe, zuletzt geaenderte zuerst. Welche die Person sieht, entscheidet RLS ueber den
 * Nutzer-Client. Offene kommen vollstaendig: ihre Gruppe in der Liste ergibt sich erst aus den Rechten.
 */
export async function loadPostList(clients: PostClients, auth: { userId: string; accessToken: string }, query: PostListQuery, log: FastifyBaseLogger): Promise<PostListResponse> {
  const select = (from: number, to: number) => {
    let posts = clients.client.from('posts').select(POST_COLUMNS).eq('organization_id', query.organizationId)
    if (query.departmentId) posts = posts.eq('department_id', query.departmentId)
    if (query.teamId) posts = posts.eq('team_id', query.teamId)
    posts = query.view === 'done' ? posts.in('status', DONE_STATUSES) : posts.not('status', 'in', `(${DONE_STATUSES.join(',')})`)
    return posts.order('updated_at', { ascending: false }).order('id').range(from, to)
  }
  let rows: PostRow[]
  let hasMore = false
  if (query.view === 'open') rows = await fetchAllRows<PostRow>((from, to) => select(from, to) as never)
  else {
    // Eine Zeile mehr als gezeigt wird sagt, ob es weitergeht.
    const page = await select(query.offset, query.offset + DONE_PAGE_SIZE)
    if (page.error) throw page.error
    hasMore = page.data.length > DONE_PAGE_SIZE
    rows = page.data.slice(0, DONE_PAGE_SIZE) as unknown as PostRow[]
  }

  const states = await loadPostStates(clients, auth, query.organizationId, rows)
  const versionIds = [...states.values()].flatMap((state) => state.version?.id ?? [])
  // Ohne Vorschaubilder bleibt die Liste brauchbar.
  const covers = await signedPostMedia(clients.service, query.organizationId, versionIds, { coverOnly: true }).catch((err: unknown) => {
    log.error({ err }, 'post list thumbnails failed')
    return null
  })
  return PostListResponseSchema.parse({
    items: rows.map((row) => {
      const state = states.get(row.id)!
      const cover = covers?.get(state.version?.id ?? '')?.[0]
      return { ...state, thumbnailUrl: cover?.mimeType?.startsWith('image/') ? cover.signedUrl : null }
    }),
    hasMore,
  })
}
