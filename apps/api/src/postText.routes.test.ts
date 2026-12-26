import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

const POST_ID = '62000000-0000-4000-8000-000000000001'
const VERSION_ID = '62000000-0000-4000-8000-000000000002'
const NEW_VERSION_ID = '62000000-0000-4000-8000-000000000003'

async function change(options: { payload?: object; roles?: readonly string[]; rpcError?: string; isVisible?: boolean } = {}) {
  const calls: unknown[] = []
  const app = await startApp({
    roleProvider: { rolesForScope: async () => (options.roles ?? ['contributor']) as never },
    supabaseClients: {
      forUser: () => ({
        from: () => chain({ data: options.isVisible === false ? null : { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: null }, error: null }),
        rpc: async (name: string, args: unknown) => { calls.push([name, args]); return options.rpcError ? { data: null, error: { message: options.rpcError } } : { data: NEW_VERSION_ID, error: null } },
      }) as unknown as SupabaseClient,
      forService: () => { throw new Error('a text is changed with the rights of the person') },
    },
  })
  const response = await app.inject({
    method: 'POST', url: `/v1/posts/${POST_ID}/versions`, payload: { expectedVersionId: VERSION_ID, title: ' Heimsieg ', caption: ' Neuer Text ', ...options.payload },
    headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
  })
  return { response, calls }
}

describe('changing the text of a post', () => {
  it('creates a new version', async () => {
    const { response, calls } = await change()
    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({ postVersionId: NEW_VERSION_ID })
    expect(calls).toEqual([['change_post_text', { target_post_id: POST_ID, expected_version_id: VERSION_ID, new_title: 'Heimsieg', new_caption: 'Neuer Text' }]])
  })

  it('needs a text and the right to write', async () => {
    const empty = await change({ payload: { caption: '  ' } })
    const viewer = await change({ roles: ['viewer'] })
    const hidden = await change({ isVisible: false })
    expect([empty, viewer, hidden].map(({ response }) => response.statusCode)).toEqual([400, 403, 404])
    expect([...empty.calls, ...viewer.calls, ...hidden.calls]).toEqual([])
  })

  it.each([
    ['insufficient_permission', 403, 'forbidden'],
    ['not_found', 404, 'not_found'],
    ['version_not_current', 409, 'version_not_current'],
    ['invalid_status', 409, 'invalid_status'],
    ['invalid_text', 422, 'invalid_text'],
  ])('answers %s with %i', async (rpcError, statusCode, error) => {
    const { response } = await change({ rpcError })
    expect(response.statusCode).toBe(statusCode)
    expect(response.json()).toMatchObject({ error })
  })
})

async function accept(candidateStatus: string, latestVersion: string | null) {
  const calls: string[] = []
  const app = await startApp({
    roleProvider: { rolesForScope: async () => ['contributor'] as never },
    supabaseClients: {
      forUser: () => ({
        from: (table: string) => chain({ data: table === 'generation_candidates' ? { organization_id: ORGANIZATION_ID, composition_session_id: VERSION_ID, status: candidateStatus } : { department_id: DEPARTMENT_ID, team_id: null, post_id: POST_ID }, error: null }),
      }) as unknown as SupabaseClient,
      forService: () => ({
        rpc: async (name: string) => { calls.push(name); return { data: { postVersionId: VERSION_ID, alreadyAccepted: candidateStatus === 'accepted' }, error: null } },
        from: (table: string) => chain({ data: table === 'post_versions' ? latestVersion && { created_by_type: latestVersion } : [], error: null }),
      }) as unknown as SupabaseClient,
    },
  })
  const response = await app.inject({ method: 'POST', url: `/v1/text-workshop/candidates/${NEW_VERSION_ID}/accept`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { response, calls }
}

describe('accepting a suggestion', () => {
  it('names the post again when the suggestion was already accepted, even if the text was changed since', async () => {
    const { response } = await accept('accepted', 'user')
    expect(response.json()).toMatchObject({ postId: POST_ID, alreadyAccepted: true })
  })

  it('does not replace a text that a person has changed', async () => {
    const { response, calls } = await accept('ready', 'user')
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: 'text_changed_by_person', postId: POST_ID })
    expect(calls).toEqual([])
  })

  it('replaces an earlier suggestion', async () => {
    const { response } = await accept('ready', 'llm')
    expect(response.statusCode).toBe(200)
  })
})

describe('listing unfinished texts', () => {
  it('leaves out those that have become a post', async () => {
    const filters: unknown[] = []
    const query = chain({ data: [], error: null })
    query.is = (...filter: unknown[]) => { filters.push(filter); return query }
    const app = await startApp({
      roleProvider: { rolesForScope: async () => ['contributor'] as never },
      supabaseClients: { forUser: () => ({ from: () => query }) as unknown as SupabaseClient, forService: () => { throw new Error('unused') } },
    })
    const response = await app.inject({ method: 'GET', url: `/v1/text-workshop/drafts?organizationId=${ORGANIZATION_ID}&departmentId=${DEPARTMENT_ID}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    expect(response.statusCode).toBe(200)
    expect(filters).toContainEqual(['post_id', null])
  })
})
