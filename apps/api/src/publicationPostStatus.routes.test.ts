import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MetaPublishError, type SocialPublisher } from '@vereinsfunk/publishing'
import { ciphertextToBytea, createSecretBox } from '@vereinsfunk/secrets'

const PUBLICATION_ID = '25000000-1000-4000-8000-000000000001'
const POST_VERSION_ID = '25000000-2000-4000-8000-000000000001'
const POST_ID = '25000000-3000-4000-8000-000000000001'
const SOCIAL_CONNECTION_ID = '25000000-4000-4000-8000-000000000001'

interface PostUpdate { payload: unknown; filters: Record<string, unknown> }

async function execute(options: { claim?: string; publishedStatus?: 'published' | 'processing'; postUpdateError?: { message: string }; publishError?: Error }) {
  const postUpdates: PostUpdate[] = []
  const publicationUpdates: unknown[] = []
  let published = false
  const publisher: SocialPublisher = {
    async validate() { return { valid: true, errors: [] } },
    async publish() { if (options.publishError) throw options.publishError; published = true; return { externalId: 'fb_post_1', status: options.publishedStatus ?? 'published' } },
    async reconcile() { return { externalId: 'fb_post_1', status: 'published' } },
  }
  const postsTable = {
    update: (payload: unknown) => {
      const filters: Record<string, unknown> = {}
      const query = {
        eq: (column: string, value: unknown) => { filters[column] = value; return query },
        then: (resolve: (result: unknown) => unknown) => { postUpdates.push({ payload, filters }); return resolve({ error: options.postUpdateError ?? null }) },
      }
      return query
    },
  }
  const app = await startApp({
    roleProvider: organizationManagerRoleProvider,
    publisher,
    supabaseClients: {
      forUser: () => ({
        from: (table: string) => {
          if (table === 'publications') {
            return chain({ data: {
              id: PUBLICATION_ID, organization_id: ORGANIZATION_ID, post_version_id: POST_VERSION_ID, social_connection_id: SOCIAL_CONNECTION_ID,
              platform: 'facebook', status: 'queued', scheduled_for: null, idempotency_key: 'publish:test:facebook:conn',
            }, error: null })
          }
          if (table === 'post_versions') return chain({ data: { id: POST_VERSION_ID, post_id: POST_ID, caption: 'Hallo Welt' }, error: null })
          if (table === 'posts') return chain({ data: { id: POST_ID, department_id: DEPARTMENT_ID, team_id: null }, error: null })
          throw new Error(`unexpected table in test fake: ${table}`)
        },
      }) as unknown as SupabaseClient,
      forService: () => ({
        rpc: async () => ({ data: options.claim ?? 'claimed', error: null }),
        from: (table: string) => {
          if (table === 'posts') return postsTable
          if (table === 'post_versions') return chain({ data: { id: POST_VERSION_ID, post_id: POST_ID, title: '', caption: 'Hallo Welt' }, error: null })
          if (table === 'policy_settings' || table === 'post_media') return chain({ data: [], error: null })
          if (table === 'publications') return { update: (payload: unknown) => { publicationUpdates.push(payload); return chain({ data: null, error: null }) } }
          if (table === 'social_connections') return chain({ data: { external_account_id: 'page-123' }, error: null })
          if (table === 'social_connection_secrets') {
            const sealed = createSecretBox({ v1: Buffer.alloc(32, 7).toString('base64') }, 'v1').seal('fake-access-token', SOCIAL_CONNECTION_ID)
            return chain({ data: { token_ciphertext: ciphertextToBytea(sealed.ciphertext), token_key_version: 'v1' }, error: null })
          }
          if (table === 'publication_attempts') return { ...chain({ data: null, error: null }), insert: async () => ({ error: null }) }
          if (table === 'publication_media_grants') return { update: () => chain({ data: null, error: null }) }
          if (table === 'audit_events') return { insert: async () => ({ error: null }) }
          throw new Error(`unexpected table in service fake: ${table}`)
        },
      }) as unknown as SupabaseClient,
    },
  })
  const response = await app.inject({
    method: 'POST', url: `/v1/publications/${PUBLICATION_ID}/execute`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
  })
  return { response, postUpdates, publicationUpdates, published }
}

describe('POST /v1/publications/:id/execute -- post status', () => {
  for (const refusal of ['approval_invalidated', 'version_not_current']) {
    it(`answers 409 ${refusal} and publishes nothing when the claim is refused`, async () => {
      const { response, published } = await execute({ claim: refusal })
      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({ error: refusal })
      expect(published).toBe(false)
    })
  }

  it('marks the scheduled post as published, only for the version that went out', async () => {
    const { response, postUpdates } = await execute({})
    expect(response.statusCode).toBe(200)
    expect(postUpdates).toEqual([{
      payload: { status: 'published' },
      filters: { id: POST_ID, status: 'scheduled', current_version_id: POST_VERSION_ID },
    }])
  })

  it('leaves the post scheduled while the provider is still processing', async () => {
    const { response, postUpdates } = await execute({ publishedStatus: 'processing' })
    expect(response.statusCode).toBe(200)
    expect(postUpdates).toEqual([])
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
    const { response } = await execute({ postUpdateError: { message: 'temporary outage' } })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'published' })
  })
})
