import type { SupabaseClient } from '@supabase/supabase-js'
import { postStatuses } from '@vereinsfunk/domain'
import { PostStatusSchema } from '@vereinsfunk/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

const POST_ID = '60000000-0000-4000-8000-000000000001'
const VERSION_ID = '60000000-0000-4000-8000-000000000002'
const OLD_VERSION_ID = '60000000-0000-4000-8000-000000000003'
const REQUEST_ID = '60000000-0000-4000-8000-000000000004'
const OLD_REQUEST_ID = '60000000-0000-4000-8000-000000000005'
const STAGE_ID = '60000000-0000-4000-8000-000000000006'
const LATER_STAGE_ID = '60000000-0000-4000-8000-000000000007'
const AUTHOR_ID = '60000000-0000-4000-8000-000000000008'
const LATER_REVIEWER_ID = '60000000-0000-4000-8000-000000000009'
const DERIVATIVE_ID = '60000000-0000-4000-8000-00000000000a'
const PENDING_DERIVATIVE_ID = '60000000-0000-4000-8000-00000000000b'
const at = (hour: number) => `2026-12-26T${String(hour).padStart(2, '0')}:00:00+00:00`

type Rows = Record<string, unknown>
const post = { id: POST_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: null, status: 'awaiting_approval', current_version_id: VERSION_ID, scheduled_for: null }
const stage = {
  id: STAGE_ID, approval_request_id: REQUEST_ID, position: 1, label: 'Abteilung', is_minor_stage: false, status: 'open',
  reviewer_snapshot: [{ userId: USER_ID }], deadline_at: null,
}
const visible: Rows = {
  posts: post,
  post_versions: [
    { id: VERSION_ID, title: 'Heimsieg', caption: 'Spiel gedreht!', created_by_user_id: AUTHOR_ID, created_at: at(10) },
    { id: OLD_VERSION_ID, title: 'Heimsieg', caption: 'Alt', created_by_user_id: AUTHOR_ID, created_at: at(7) },
  ],
  approval_requests: [
    { id: REQUEST_ID, post_version_id: VERSION_ID, invalidated_at: null, self_approval_allowed: false, allow_same_reviewer_across_stages: false, created_at: at(10) },
    { id: OLD_REQUEST_ID, post_version_id: OLD_VERSION_ID, invalidated_at: at(10), self_approval_allowed: false, allow_same_reviewer_across_stages: false, created_at: at(8) },
  ],
  approval_stages: [stage, { ...stage, id: LATER_STAGE_ID, position: 2, label: 'Verein', status: 'pending', reviewer_snapshot: [{ userId: LATER_REVIEWER_ID }] }],
  approval_decisions: [{ id: '60000000-0000-4000-8000-00000000000c', approval_request_id: OLD_REQUEST_ID, approval_stage_id: '60000000-0000-4000-8000-00000000000d', decided_by: USER_ID, decision: 'changes_requested', reason: 'Bitte das Ergebnis nennen.', created_at: at(9) }],
  approval_route_changes: [],
  publications: [],
  composition_sessions: [{ post_id: POST_ID }],
  profiles: [{ id: AUTHOR_ID, display_name: 'Mika' }, { id: USER_ID, display_name: 'Alex' }, { id: LATER_REVIEWER_ID, display_name: 'Sam' }],
  policy_settings: [],
}
const media: Rows = {
  post_media: [
    { id: '60000000-0000-4000-8000-000000000011', post_version_id: VERSION_ID, position: 1, alt_text: '', media_derivative_id: PENDING_DERIVATIVE_ID },
    { id: '60000000-0000-4000-8000-000000000010', post_version_id: VERSION_ID, position: 0, alt_text: 'Jubel', media_derivative_id: DERIVATIVE_ID },
  ].sort((a, b) => a.position - b.position),
  media_derivatives: [
    { id: DERIVATIVE_ID, media_asset_id: DERIVATIVE_ID, bucket_id: 'rendered-media', object_path: 'fertig.jpg', mime_type: 'image/jpeg', status: 'ready' },
    { id: PENDING_DERIVATIVE_ID, media_asset_id: DERIVATIVE_ID, bucket_id: 'rendered-media', object_path: 'unfertig.jpg', mime_type: 'image/jpeg', status: 'processing' },
  ],
  media_assets: [{ id: DERIVATIVE_ID, mime_type: 'image/jpeg', scan_status: 'clean', people_reviewed_at: at(6) }],
  face_regions: [], approval_decisions: [], approval_stages: [], policy_settings: [], organization_subscriptions: null, publications: [],
}

async function load(options: { visibleRows?: Rows; roles?: readonly string[]; storageError?: Error; missingPaths?: readonly string[]; latestRequests?: Rows[]; publications?: Rows[]; mediaRows?: Rows } = {}) {
  const rows: Rows = { ...visible, ...options.visibleRows }
  const latestRequests = options.latestRequests ?? rows.approval_requests
  const signedPaths: string[] = []
  const serviceTables: string[] = []
  const read = (source: Rows, log?: string[]) => (table: string) => {
    log?.push(table)
    if (!(table in source)) throw new Error(`unexpected table: ${table}`)
    return chain({ data: source[table], error: null })
  }
  const app = await startApp({
    supabaseClients: {
      forUser: () => ({ from: read(rows) }) as unknown as SupabaseClient,
      forService: () => ({
        from: (table: string) => {
          const data = table === 'post_versions' ? { title: 'Heimsieg', caption: 'Spiel gedreht!' } : table === 'approval_requests' ? latestRequests : table === 'publications' && options.publications ? options.publications : { ...media, ...options.mediaRows }[table]
          serviceTables.push(table)
          if (data === undefined) throw new Error(`unexpected service table: ${table}`)
          return chain({ data, error: null })
        },
        storage: { from: () => ({ createSignedUrls: async (paths: string[]) => {
          signedPaths.push(...paths)
          if (options.storageError) return { data: null, error: options.storageError }
          return { data: paths.map((path) => (options.missingPaths?.includes(path) ? { path, signedUrl: '', error: 'not found' } : { path, signedUrl: `https://storage.example/${path}`, error: null })), error: null }
        } }) },
      }) as unknown as SupabaseClient,
    },
    roleProvider: { rolesForScope: async () => (options.roles ?? []) as never },
  })
  const response = await app.inject({ method: 'GET', url: `/v1/posts/${POST_ID}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { response, signedPaths, serviceTables }
}

describe('GET /v1/posts/:id', () => {
  beforeEach(() => { vi.stubEnv('INTERNAL_API_TOKEN', 'internal-token-with-at-least-32-characters') })
  afterEach(() => { vi.unstubAllEnvs() })

  it('shows a reviewer the text, the finished picture and the stage to decide', async () => {
    const { response, signedPaths } = await load()

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body).toMatchObject({
      status: 'awaiting_approval', version: { id: VERSION_ID, title: 'Heimsieg', caption: 'Spiel gedreht!', authorName: 'Mika' },
      decision: { stageId: STAGE_ID, label: 'Abteilung', isOverdue: false }, waitingFor: ['Alex'], approvalInvalidated: false, canEdit: false,
    })
    expect(body.media.map((item: { signedUrl: string | null }) => item.signedUrl)).toEqual(['https://storage.example/fertig.jpg', null])
    expect(signedPaths).toEqual(['fertig.jpg'])
  })

  it('keeps the reviewers of a stage that is not open yet to itself', async () => {
    const { response } = await load()

    expect(response.body).not.toContain('Sam')
  })

  it('answers 404 without touching the media of a post the person cannot see', async () => {
    const { response, serviceTables, signedPaths } = await load({ visibleRows: { posts: null } })

    expect(response.statusCode).toBe(404)
    expect(serviceTables).toEqual([])
    expect(signedPaths).toEqual([])
  })

  it('does not offer a decision to anyone who is not a reviewer', async () => {
    const { response } = await load({ visibleRows: { approval_stages: [{ ...stage, reviewer_snapshot: [{ userId: LATER_REVIEWER_ID }] }] } })

    expect(response.json()).toMatchObject({ decision: null, waitingFor: ['Sam'] })
  })

  it('marks an invalidated approval instead of offering a decision', async () => {
    const { response } = await load({ visibleRows: { approval_requests: [{ ...(visible.approval_requests as Rows[])[0], invalidated_at: at(12) }] } })

    expect(response.json()).toMatchObject({ decision: null, waitingFor: [], approvalInvalidated: true })
  })

  it('lists what happened to every version, newest first, with the reasons', async () => {
    const { response } = await load()

    expect(response.json().history.map((entry: { kind: string; actorName: string | null; reason: string | null }) => [entry.kind, entry.actorName, entry.reason])).toEqual([
      ['approval_requested', null, null], ['version_created', 'Mika', null], ['changes_requested', 'Alex', 'Bitte das Ergebnis nennen.'],
      ['approval_requested', null, null], ['version_created', 'Mika', null],
    ])
  })

  it('lets the text change until the post is planned, a new suggestion only before a person changed it', async () => {
    const may = async (status: string, options: Parameters<typeof load>[0] = {}) => {
      const { canChangeText, canRewrite, canSubmit } = (await load({ roles: ['editor'], ...options, visibleRows: { posts: { ...post, status }, ...options.visibleRows } })).response.json()
      return { canChangeText, canRewrite, canSubmit }
    }
    const written = (type: string) => ({ visibleRows: { post_versions: [{ ...(visible.post_versions as Rows[])[0], created_by_type: type }] } })

    expect(await may('draft_ready', written('llm'))).toEqual({ canChangeText: true, canRewrite: true, canSubmit: true })
    expect(await may('draft_ready', written('user'))).toEqual({ canChangeText: true, canRewrite: false, canSubmit: true })
    expect(await may('awaiting_approval', written('llm'))).toEqual({ canChangeText: true, canRewrite: false, canSubmit: false })
    expect(await may('approved')).toMatchObject({ canChangeText: true, canSubmit: false })
    expect(await may('scheduled')).toMatchObject({ canChangeText: false })
    expect(await may('published')).toMatchObject({ canChangeText: false })
    expect(await may('draft_ready', { roles: ['viewer'] })).toEqual({ canChangeText: false, canRewrite: false, canSubmit: false })
  })

  it('lets editors continue a post that came back, but not one waiting for approval', async () => {
    const roles = ['department_admin']
    const returned = await load({ roles, visibleRows: { posts: { ...post, status: 'changes_requested' } } })
    const waiting = await load({ roles })

    expect(returned.response.json().canEdit).toBe(true)
    expect(waiting.response.json().canEdit).toBe(false)
  })

  it('lets contributors continue their own post, but nobody without its text session', async () => {
    const returned = { posts: { ...post, status: 'changes_requested' } }
    const own = await load({ roles: ['contributor'], visibleRows: returned })
    const foreign = await load({ roles: ['contributor'], visibleRows: { ...returned, composition_sessions: [] } })
    const viewer = await load({ roles: ['viewer'], visibleRows: returned })

    expect(own.response.json().canEdit).toBe(true)
    expect(foreign.response.json().canEdit).toBe(false)
    expect(viewer.response.json().canEdit).toBe(false)
  })

  it('offers a new version when an approval no longer counts, unless publishing has started', async () => {
    const publication = { id: '60000000-0000-4000-8000-000000000013', post_version_id: VERSION_ID, platform: 'facebook', scheduled_for: null }
    const invalidated = { posts: { ...post, status: 'scheduled' }, approval_requests: [{ ...(visible.approval_requests as Rows[])[0], invalidated_at: at(12) }] }
    const planned = await load({ roles: ['editor'], visibleRows: { ...invalidated, publications: [{ ...publication, status: 'queued' }] } })
    const unclear = await load({ roles: ['editor'], visibleRows: { ...invalidated, publications: [{ ...publication, status: 'action_required' }] } })
    const valid = await load({ roles: ['editor'], visibleRows: { posts: { ...post, status: 'approved' } } })

    expect(planned.response.json().canEdit).toBe(true)
    expect(unclear.response.json().canEdit).toBe(false)
    expect(valid.response.json().canEdit).toBe(false)
  })

  it('offers to delete a draft only to those who may, and never once it was submitted', async () => {
    const draft = { visibleRows: { posts: { ...post, status: 'draft_ready' } }, latestRequests: [] }

    expect((await load({ roles: ['editor'], ...draft })).response.json().canDelete).toBe(true)
    expect((await load({ roles: ['contributor'], ...draft })).response.json().canDelete).toBe(false)
    expect((await load({ roles: ['editor'], ...draft, publications: [{ id: POST_ID }] })).response.json().canDelete).toBe(false)
    expect((await load({ roles: ['editor'], visibleRows: { posts: { ...post, status: 'changes_requested' } } })).response.json().canDelete).toBe(false)
    expect((await load({ roles: ['editor'] })).response.json().canDelete).toBe(false)
  })

  it('says so to an editor, too, who may not read the approval itself', async () => {
    const { response } = await load({
      roles: ['editor'], latestRequests: [{ post_version_id: VERSION_ID, invalidated_at: at(12), created_at: at(10) }],
      visibleRows: { posts: { ...post, status: 'approved' }, approval_requests: [], approval_stages: [], approval_decisions: [] },
    })

    expect(response.json()).toMatchObject({ approvalInvalidated: true, canEdit: true })
  })

  it('names only people who may still decide', async () => {
    const reviewers = [{ userId: AUTHOR_ID }, { userId: USER_ID }, { userId: LATER_REVIEWER_ID }]
    const second = {
      approval_stages: [{ ...stage, status: 'approved' }, { ...stage, id: LATER_STAGE_ID, position: 2, reviewer_snapshot: reviewers }],
      approval_decisions: [{ id: '60000000-0000-4000-8000-00000000000c', approval_request_id: REQUEST_ID, approval_stage_id: STAGE_ID, decided_by: USER_ID, decision: 'approved', reason: null, created_at: at(11) }],
    }
    const strict = await load({ visibleRows: second })
    const open = await load({ visibleRows: { ...second, approval_requests: [{ ...(visible.approval_requests as Rows[])[0], self_approval_allowed: true, allow_same_reviewer_across_stages: true }] } })

    expect(strict.response.json().waitingFor).toEqual(['Sam'])
    expect(open.response.json().waitingFor).toEqual(['Mika', 'Alex', 'Sam'])
  })

  it('tells a file that cannot be fetched from one that is still being prepared', async () => {
    const { response } = await load({ missingPaths: ['fertig.jpg'] })

    expect(response.json().media).toMatchObject([{ isReady: true, signedUrl: null }, { isReady: false, signedUrl: null }])
  })

  it('fails instead of hiding the media when the storage is down', async () => {
    const { response } = await load({ storageError: new Error('storage down') })

    expect(response.statusCode).toBe(500)
  })

  it('works for a post without a text', async () => {
    const { response } = await load({ visibleRows: { posts: { ...post, status: 'generating', current_version_id: null }, post_versions: [], approval_requests: [], approval_stages: [] } })

    expect(response.json()).toMatchObject({ version: null, media: [], decision: null, history: [] })
  })

  const channel = (id: string, platform: string, displayName: string) => ({ id, platform, display_name: displayName, status: 'active', archived_at: null, responsible_profile_id: null })
  const INSTAGRAM_ID = '60000000-0000-4000-8000-000000000021'
  const channels = {
    social_connections: [channel(INSTAGRAM_ID, 'instagram', '@sv_nordstadt'), channel('60000000-0000-4000-8000-000000000022', 'facebook', 'Ohne Freigabe')],
    channel_scopes: [{ social_connection_id: INSTAGRAM_ID, scope: 'organization', department_id: null, team_id: null, can_schedule: true }],
    policy_settings: null,
    post_versions: [{ ...(visible.post_versions as Rows[])[0], effective_config_snapshot: {} }],
  }
  const publication = (status: string, scheduledFor: string | null) => ({ id: '60000000-0000-4000-8000-000000000023', post_version_id: VERSION_ID, platform: 'instagram', status, scheduled_for: scheduledFor })
  const oneReadyPicture = { post_media: [(media.post_media as Rows[])[0]], media_derivatives: [(media.media_derivatives as Rows[])[0]] }
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

  it('offers the channels of an approved post only to those who may publish', async () => {
    const approved = { ...channels, posts: { ...post, status: 'approved' } }
    const publisher = await load({ roles: ['department_admin'], visibleRows: approved, mediaRows: oneReadyPicture })
    const editor = await load({ roles: ['editor'], visibleRows: approved })

    expect(publisher.response.json().publishing).toEqual({ isEnabled: true, canSchedule: true, canChange: false, canCancel: false, blockers: [], channels: [{ id: INSTAGRAM_ID, platform: 'instagram', name: '@sv_nordstadt', needsPicture: false, isTextTooLong: false }] })
    expect(editor.response.json().publishing).toBeNull()
  })

  it('says beforehand that Instagram takes no post without a picture', async () => {
    const { response } = await load({ roles: ['department_admin'], visibleRows: { ...channels, posts: { ...post, status: 'approved' } }, mediaRows: { post_media: [] } })

    expect(response.json().publishing.channels).toMatchObject([{ platform: 'instagram', needsPicture: true }])
  })

  it('says beforehand that a text is too long for a platform', async () => {
    const tooLong = async (caption: string) => {
      const { response } = await load({ roles: ['department_admin'], visibleRows: { ...channels, posts: { ...post, status: 'approved' }, post_versions: [{ ...channels.post_versions[0], caption }] } })
      return response.json().publishing.channels[0].isTextTooLong
    }
    expect([await tooLong('a'.repeat(2200)), await tooLong('a'.repeat(2201))]).toEqual([false, true])
  })

  it('names what stands in the way before anyone picks a time', async () => {
    const { response } = await load({
      roles: ['department_admin'], visibleRows: { ...channels, posts: { ...post, status: 'approved' } },
      mediaRows: { media_assets: [{ id: DERIVATIVE_ID, mime_type: 'image/jpeg', scan_status: 'pending', people_reviewed_at: at(6) }] },
    })

    expect(response.json().publishing.blockers).toContain('scan_pending')
  })

  it('says beforehand that publishing is switched off', async () => {
    vi.stubEnv('PUBLISHING_MODE', 'disabled')
    const { response } = await load({ roles: ['department_admin'], visibleRows: { ...channels, posts: { ...post, status: 'approved' } } })

    expect(response.json().publishing.isEnabled).toBe(false)
  })

  it('lets the time change until a channel has started, and after it failed', async () => {
    const change = async (status: string) =>
      (await load({ roles: ['department_admin'], visibleRows: { posts: { ...post, status: 'scheduled' }, publications: [publication(status, minutesAgo(5))] } })).response.json().publishing?.canChange ?? false

    expect(await change('queued')).toBe(true)
    expect(await change('failed')).toBe(true)
    expect(await change('uploading')).toBe(false)
    expect(await change('action_required')).toBe(false)
  })

  it('lets a failed channel be given up although the approval no longer holds', async () => {
    const { response } = await load({
      roles: ['department_admin'],
      visibleRows: {
        posts: { ...post, status: 'partially_published' }, publications: [publication('failed', minutesAgo(5))],
        approval_requests: [{ ...(visible.approval_requests as Rows[])[0], invalidated_at: at(9) }],
      },
    })

    expect(response.json().publishing).toMatchObject({ canChange: false, canCancel: true })
  })

  it('asks for a new time once a post is more than an hour late, or has none', async () => {
    const state = async (scheduledFor: string | null) => {
      const { response } = await load({ roles: ['department_admin'], visibleRows: { approval_stages: [], posts: { ...post, status: 'scheduled' }, publications: [publication('queued', scheduledFor)] } })
      return [response.json().needsTime, response.json().group]
    }

    expect(await state(minutesAgo(61))).toEqual([true, 'needs_you'])
    expect(await state(minutesAgo(59))).toEqual([false, 'planned'])
    expect(await state(null)).toEqual([true, 'needs_you'])
  })

  it('knows every status of the database', () => {
    expect(PostStatusSchema.options).toEqual([...postStatuses])
  })
})
