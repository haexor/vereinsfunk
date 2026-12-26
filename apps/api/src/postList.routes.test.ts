import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `61000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const AUTHOR_ID = id(900)
const at = '2026-12-26T10:00:00+00:00'

type Row = Record<string, unknown>
const post = (n: number, status: string, versionId: number | null = n + 100): Row => ({
  id: id(n), organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: null, status, current_version_id: versionId === null ? null : id(versionId), scheduled_for: null,
})
const version = (n: number, author = AUTHOR_ID): Row => ({ id: id(n + 100), title: `Beitrag ${n}`, caption: 'Geheimer Entwurfstext', created_by_user_id: author })

/** Wendet eq/in/not/range wirklich an: die Liste mischt Zeilen vieler Beitraege. */
function table(rows: Row[], calls: [string, unknown][]) {
  let data = rows
  const builder: Record<string, unknown> = {
    select: () => builder, order: () => builder,
    eq: (column: string, value: unknown) => { calls.push([column, value]); data = data.filter((row) => !(column in row) || row[column] === value); return builder },
    in: (column: string, values: unknown[]) => { data = data.filter((row) => values.includes(row[column])); return builder },
    not: (column: string, _operator: string, list: string) => { data = data.filter((row) => !list.includes(String(row[column]))); return builder },
    or: () => builder,
    range: (from: number, to: number) => { data = data.slice(from, to + 1); return builder },
    maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => resolve({ data, error: null }),
  }
  return builder
}

async function list(query: string, options: { posts: Row[]; versions?: Row[]; tables?: Record<string, Row[]>; service?: Record<string, Row[]>; roles?: string[]; storageDown?: boolean }) {
  const calls: [string, unknown][] = []
  const visible: Record<string, Row[]> = {
    posts: options.posts, post_versions: options.versions ?? [], approval_requests: [], approval_stages: [], approval_decisions: [], publications: [], composition_sessions: [],
    profiles: [{ id: AUTHOR_ID, display_name: 'Mika' }, { id: USER_ID, display_name: 'Alex' }], ...options.tables,
  }
  const service: Record<string, Row[]> = { approval_requests: visible.approval_requests!, approval_decisions: [], approval_stages: [], policy_settings: [], organization_subscriptions: [], post_media: [], media_derivatives: [], ...options.service }
  const read = (source: Record<string, Row[]>, log: [string, unknown][]) => (name: string) => {
    if (!source[name]) throw new Error(`unexpected table: ${name}`)
    return table(source[name], name === 'posts' ? log : [])
  }
  const app = await startApp({
    supabaseClients: {
      forUser: () => ({ from: read(visible, calls) }) as unknown as SupabaseClient,
      forService: () => ({
        from: read(service, []),
        storage: { from: () => ({ createSignedUrls: async (paths: string[]) => options.storageDown
          ? { data: null, error: new Error('storage down') }
          : { data: paths.map((path) => ({ path, signedUrl: `https://storage.example/${path}`, error: null })), error: null } }) },
      }) as unknown as SupabaseClient,
    },
    roleProvider: { rolesForScope: async () => (options.roles ?? []) as never },
  })
  const response = await app.inject({ method: 'GET', url: `/v1/posts?organizationId=${ORGANIZATION_ID}&${query}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { response, calls, items: response.statusCode === 200 ? (response.json().items as Record<string, unknown>[]) : [] }
}

describe('GET /v1/posts', () => {
  it('needs a signed-in person and a club', async () => {
    const app = await startApp({})
    expect((await app.inject({ method: 'GET', url: `/v1/posts?organizationId=${ORGANIZATION_ID}&view=open` })).statusCode).toBe(401)
    const headers = { authorization: `Bearer ${await signAccessToken(USER_ID)}` }
    expect((await app.inject({ method: 'GET', url: '/v1/posts?view=open', headers })).statusCode).toBe(400)
  })

  it('reads with the rights of the person and only the chosen group', async () => {
    const { calls } = await list(`view=open&departmentId=${DEPARTMENT_ID}&teamId=${id(800)}`, { posts: [] })

    expect(calls).toEqual([['organization_id', ORGANIZATION_ID], ['department_id', DEPARTMENT_ID], ['team_id', id(800)]])
  })

  it('separates open posts from finished ones', async () => {
    const posts = [post(1, 'draft_ready'), post(2, 'published'), post(3, 'cancelled'), post(4, 'scheduled')]

    expect((await list('view=open', { posts })).items.map((item) => [item.id, item.group])).toEqual([[id(1), 'in_progress'], [id(4), 'planned']])
    expect((await list('view=done', { posts })).items.map((item) => [item.id, item.group])).toEqual([[id(2), 'done'], [id(3), 'done']])
  })

  it('pages through finished posts', async () => {
    const posts = Array.from({ length: 21 }, (_, n) => post(n + 1, 'published', null))
    const first = await list('view=done', { posts })
    const second = await list('view=done&offset=20', { posts })

    expect([first.items.length, first.response.json().hasMore]).toEqual([20, true])
    expect([second.items.length, second.response.json().hasMore]).toEqual([1, false])
  })

  it('keeps the state of different posts apart', async () => {
    const request = (n: number, invalidated: string | null = null): Row => ({ id: id(n + 200), organization_id: ORGANIZATION_ID, post_version_id: id(n + 100), invalidated_at: invalidated, self_approval_allowed: false, allow_same_reviewer_across_stages: false, created_at: at })
    const stage = (n: number, reviewer: string): Row => ({ id: id(n + 300), approval_request_id: id(n + 200), position: 1, label: 'Abteilung', is_minor_stage: false, status: 'open', reviewer_snapshot: [{ userId: reviewer }], deadline_at: null })
    const { items } = await list('view=open', {
      posts: [post(1, 'awaiting_approval'), post(2, 'awaiting_approval'), post(3, 'changes_requested'), post(4, 'awaiting_approval')],
      versions: [version(1), version(2, USER_ID), version(3, USER_ID), version(4)],
      roles: ['department_admin'],
      tables: {
        approval_requests: [request(1), request(2), request(3), request(4, at)],
        approval_stages: [stage(1, USER_ID), stage(2, AUTHOR_ID), stage(4, AUTHOR_ID)],
        approval_decisions: [{ id: id(400), approval_request_id: id(203), approval_stage_id: id(303), decided_by: AUTHOR_ID, decision: 'changes_requested', reason: 'Bitte kürzen.', created_at: at }],
        composition_sessions: [{ post_id: id(3) }],
      },
    })

    expect(items.map((item) => ({ group: item.group, decide: item.decision !== null, waitingFor: item.waitingFor, returned: item.returned, canEdit: item.canEdit, restart: item.restartableApprovalId }))).toEqual([
      { group: 'needs_you', decide: true, waitingFor: ['Alex'], returned: null, canEdit: false, restart: null },
      { group: 'in_progress', decide: false, waitingFor: ['Mika'], returned: null, canEdit: false, restart: null },
      { group: 'needs_you', decide: false, waitingFor: [], returned: { actorName: 'Mika', reason: 'Bitte kürzen.' }, canEdit: true, restart: null },
      { group: 'needs_you', decide: false, waitingFor: [], returned: null, canEdit: false, restart: id(204) },
    ])
  })

  it('offers a restart neither to the author nor without the right to manage the group', async () => {
    const options = {
      posts: [post(1, 'awaiting_approval')],
      tables: { approval_requests: [{ id: id(201), post_version_id: id(101), invalidated_at: at, self_approval_allowed: false, allow_same_reviewer_across_stages: false, created_at: at }] },
    }
    const own = await list('view=open', { ...options, versions: [version(1, USER_ID)], roles: ['department_admin'] })
    const editor = await list('view=open', { ...options, versions: [version(1)], roles: ['editor'] })

    for (const { items } of [own, editor]) expect(items[0]).toMatchObject({ restartableApprovalId: null, group: 'in_progress', approvalInvalidated: true })
  })

  it('shows the first picture, but no text, and survives missing pictures', async () => {
    const options = {
      posts: [post(1, 'draft_ready')], versions: [version(1)],
      service: {
        post_media: [{ id: id(500), organization_id: ORGANIZATION_ID, post_version_id: id(101), position: 0, alt_text: '', media_derivative_id: id(501) }],
        media_derivatives: [{ id: id(501), organization_id: ORGANIZATION_ID, object_path: 'bild.jpg', mime_type: 'image/jpeg', status: 'ready' }],
      },
    }
    const { items, response } = await list('view=open', options)
    const down = await list('view=open', { ...options, storageDown: true })

    expect(items[0]).toMatchObject({ thumbnailUrl: 'https://storage.example/bild.jpg', version: { title: 'Beitrag 1', authorName: 'Mika' } })
    expect(response.body).not.toContain('Geheimer Entwurfstext')
    expect(down.items[0]).toMatchObject({ thumbnailUrl: null })
  })
})
