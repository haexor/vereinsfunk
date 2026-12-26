import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MetaPublishError, type SocialPublisher } from '@vereinsfunk/publishing'
import { ciphertextToBytea, createSecretBox } from '@vereinsfunk/secrets'

const PUBLICATION_ID = '25000000-1000-4000-8000-000000000001'
const POST_VERSION_ID = '25000000-2000-4000-8000-000000000001'
const POST_ID = '25000000-3000-4000-8000-000000000001'
const SOCIAL_CONNECTION_ID = '25000000-4000-4000-8000-000000000001'

const INTERNAL_TOKEN = 'internal-token-with-at-least-32-characters'
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()

async function execute(options: { claim?: string; publishedStatus?: 'published' | 'processing'; settleError?: { message: string }; publishError?: Error; worker?: { token: string }; scheduledFor?: string | null }) {
  const settled: unknown[] = []
  const auditActors: unknown[] = []
  const publicationUpdates: unknown[] = []
  let published = false
  const publisher: SocialPublisher = {
    async validate() { return { valid: true, errors: [] } },
    async publish() { if (options.publishError) throw options.publishError; published = true; return { externalId: 'fb_post_1', status: options.publishedStatus ?? 'published' } },
    async reconcile() { return { externalId: 'fb_post_1', status: 'published' } },
  }
  const publicationRow = {
    id: PUBLICATION_ID, organization_id: ORGANIZATION_ID, post_version_id: POST_VERSION_ID, social_connection_id: SOCIAL_CONNECTION_ID,
    platform: 'facebook', status: 'queued', scheduled_for: options.scheduledFor ?? null, idempotency_key: 'publish:test:facebook:conn',
  }
  const postRow = { id: POST_ID, department_id: DEPARTMENT_ID, team_id: null }
  const app = await startApp({
    roleProvider: organizationManagerRoleProvider,
    publisher,
    supabaseClients: {
      forUser: () => ({
        from: (table: string) => {
          if (table === 'publications') {
            return chain({ data: publicationRow, error: null })
          }
          if (table === 'post_versions') return chain({ data: { id: POST_VERSION_ID, post_id: POST_ID, caption: 'Hallo Welt' }, error: null })
          if (table === 'posts') return chain({ data: postRow, error: null })
          throw new Error(`unexpected table in test fake: ${table}`)
        },
      }) as unknown as SupabaseClient,
      forService: () => ({
        rpc: async (name: string, args: unknown) => {
          if (name === 'claim_publication_for_execution') return { data: options.claim ?? 'claimed', error: null }
          settled.push([name, args])
          return { data: 'published', error: options.settleError ?? null }
        },
        from: (table: string) => {
          if (table === 'posts') return chain({ data: postRow, error: null })
          if (table === 'post_versions') return chain({ data: { id: POST_VERSION_ID, post_id: POST_ID, title: '', caption: 'Hallo Welt' }, error: null })
          if (table === 'policy_settings' || table === 'post_media') return chain({ data: [], error: null })
          if (table === 'publications') return { ...chain({ data: publicationRow, error: null }), update: (payload: unknown) => { publicationUpdates.push(payload); return chain({ data: null, error: null }) } }
          if (table === 'social_connections') return chain({ data: { external_account_id: 'page-123' }, error: null })
          if (table === 'social_connection_secrets') {
            const sealed = createSecretBox({ v1: Buffer.alloc(32, 7).toString('base64') }, 'v1').seal('fake-access-token', SOCIAL_CONNECTION_ID)
            return chain({ data: { token_ciphertext: ciphertextToBytea(sealed.ciphertext), token_key_version: 'v1' }, error: null })
          }
          if (table === 'publication_attempts') return { ...chain({ data: null, error: null }), insert: async () => ({ error: null }) }
          if (table === 'publication_media_grants') return { update: () => chain({ data: null, error: null }) }
          if (table === 'audit_events') return { insert: async (row: { actor_user_id: unknown }) => { auditActors.push(row.actor_user_id); return { error: null } } }
          throw new Error(`unexpected table in service fake: ${table}`)
        },
      }) as unknown as SupabaseClient,
    },
  })
  const response = await app.inject({
    method: 'POST', url: `/v1/${options.worker ? 'internal/' : ''}publications/${PUBLICATION_ID}/execute`,
    headers: { authorization: `Bearer ${options.worker?.token ?? await signAccessToken(USER_ID)}` },
  })
  return { response, settled, auditActors, publicationUpdates, published }
}

describe('POST /v1/publications/:id/execute -- post status', () => {
  for (const refusal of ['approval_invalidated', 'version_not_current', 'channel_not_allowed']) {
    it(`answers 409 ${refusal} and publishes nothing when the claim is refused`, async () => {
      const { response, published } = await execute({ claim: refusal })
      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({ error: refusal })
      expect(published).toBe(false)
    })
  }

  it.each([
    ['success', {}],
    ['failure', { publishError: new Error('Meta request failed (400)') }],
  ])('derives the post status from all channels after a %s', async (_, options) => {
    const { settled, auditActors } = await execute(options)
    expect(settled).toEqual([['settle_post_publications', { target_post_id: POST_ID }]])
    expect(auditActors).toEqual([USER_ID])
  })

  it('does not publish when the time was moved in the last moment', async () => {
    const { response, published } = await execute({ claim: 'not_due_yet' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'not_due_yet' })
    expect(published).toBe(false)
  })

  it.each([
    ['failed', true],
    ['action_required', false],
  ])('stores %s when the publisher reports nothingPublished=%s', async (expected, nothingPublished) => {
    const { response, publicationUpdates } = await execute({ publishError: new MetaPublishError('Meta container processing ended with ERROR', [], nothingPublished) })
    expect(response.statusCode).toBe(502)
    expect(publicationUpdates).toEqual([{ status: expected }])
  })

  it('reports success although the post status could not be written', async () => {
    const { response } = await execute({ settleError: { message: 'temporary outage' } })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'published' })
  })
})

describe('POST /v1/internal/publications/:id/execute', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('publishes what is due, without a person as actor', async () => {
    vi.stubEnv('INTERNAL_API_TOKEN', INTERNAL_TOKEN)
    const { response, published, auditActors } = await execute({ worker: { token: INTERNAL_TOKEN }, scheduledFor: minutesFromNow(-5) })
    expect(response.statusCode).toBe(200)
    expect(published).toBe(true)
    expect(auditActors).toEqual([null])
  })

  it.each([
    ['a wrong token', INTERNAL_TOKEN, `${INTERNAL_TOKEN}x`],
    ['no configured token', '', ''],
  ])('refuses %s', async (_, configured, token) => {
    vi.stubEnv('INTERNAL_API_TOKEN', configured)
    const { response, published } = await execute({ worker: { token }, scheduledFor: minutesFromNow(-5) })
    expect(response.statusCode).toBe(401)
    expect(published).toBe(false)
  })

  it('refuses the session of a person', async () => {
    vi.stubEnv('INTERNAL_API_TOKEN', INTERNAL_TOKEN)
    const { response } = await execute({ worker: { token: await signAccessToken(USER_ID) }, scheduledFor: minutesFromNow(-5) })
    expect(response.statusCode).toBe(401)
  })

  it.each([
    ['more than an hour late', minutesFromNow(-61), 'overdue'],
    ['without a time', null, 'overdue'],
    ['not due yet', minutesFromNow(5), 'not_due_yet'],
  ])('never sends on its own what is %s', async (_, scheduledFor, error) => {
    vi.stubEnv('INTERNAL_API_TOKEN', INTERNAL_TOKEN)
    const { response, published } = await execute({ worker: { token: INTERNAL_TOKEN }, scheduledFor })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error })
    expect(published).toBe(false)
  })

  it('sends nothing while publishing is switched off', async () => {
    vi.stubEnv('INTERNAL_API_TOKEN', INTERNAL_TOKEN)
    vi.stubEnv('PUBLISHING_MODE', 'disabled')
    const { response, published } = await execute({ worker: { token: INTERNAL_TOKEN }, scheduledFor: minutesFromNow(-5) })
    expect(response.statusCode).toBe(503)
    expect(published).toBe(false)
  })
})
