import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { USER_ID, signAccessToken, startApp } from './testSupport.js'

const POST_ID = '61000000-0000-4000-8000-000000000001'
const VERSION_ID = '61000000-0000-4000-8000-000000000002'
const CHANNELS = ['61000000-0000-4000-8000-000000000003', '61000000-0000-4000-8000-000000000004']
const LATER = '2099-05-01T10:00:00+00:00'
const schedule = `/v1/post-versions/${VERSION_ID}/schedule-channels`
const reschedule = `/v1/posts/${POST_ID}/reschedule`
const unschedule = `/v1/posts/${POST_ID}/unschedule`

async function send(url: string, payload?: object, rpcError?: string) {
  const calls: unknown[] = []
  const app = await startApp({ supabaseClients: {
    forUser: () => ({ rpc: async (name: string, args: unknown) => { calls.push([name, args]); return { data: null, error: rpcError ? { message: rpcError } : null } } }) as unknown as SupabaseClient,
    forService: () => { throw new Error('scheduling runs with the rights of the person') },
  } })
  const response = await app.inject({ method: 'POST', url, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { response, calls }
}

beforeEach(() => { vi.stubEnv('INTERNAL_API_TOKEN', 'internal-token-with-at-least-32-characters') })
afterEach(() => { vi.unstubAllEnvs() })

describe('scheduling a post', () => {
  it('schedules all chosen channels in one call', async () => {
    const { response, calls } = await send(schedule, { socialConnectionIds: CHANNELS, scheduledFor: LATER })
    expect(response.statusCode).toBe(204)
    expect(calls).toEqual([['schedule_post_publications', { target_post_version_id: VERSION_ID, target_social_connection_ids: CHANNELS, target_scheduled_for: LATER }]])
  })

  it('takes no time as right now', async () => {
    const { calls } = await send(reschedule, { scheduledFor: null })
    expect(calls).toEqual([['reschedule_post_publications', { target_post_id: POST_ID, target_scheduled_for: null }]])
  })

  it('cancels, even while publishing is switched off', async () => {
    vi.stubEnv('PUBLISHING_MODE', 'disabled')
    const { response, calls } = await send(unschedule)
    expect(response.statusCode).toBe(204)
    expect(calls).toEqual([['cancel_post_publications', { target_post_id: POST_ID }]])
  })

  it.each([[schedule, { socialConnectionIds: CHANNELS, scheduledFor: LATER }], [reschedule, { scheduledFor: LATER }]])('refuses %s while publishing is switched off', async (url, payload) => {
    vi.stubEnv('PUBLISHING_MODE', 'disabled')
    const { response, calls } = await send(url, payload)
    expect(response.statusCode).toBe(503)
    expect(calls).toEqual([])
  })

  it.each([[schedule, { socialConnectionIds: CHANNELS }], [reschedule, {}]])('refuses a time in the past for %s', async (url, payload) => {
    const { response, calls } = await send(url, { ...payload, scheduledFor: '2020-01-01T10:00:00+00:00' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: 'time_in_past' })
    expect(calls).toEqual([])
  })

  it('schedules nothing that nobody would send', async () => {
    vi.stubEnv('INTERNAL_API_TOKEN', '')
    expect((await send(reschedule, { scheduledFor: LATER })).response.statusCode).toBe(503)
  })

  it('needs a channel', async () => {
    expect((await send(schedule, { socialConnectionIds: [], scheduledFor: LATER })).response.statusCode).toBe(400)
  })

  it.each([
    ['insufficient_permission', 403, 'forbidden'],
    ['not_found', 404, 'not_found'],
    ['invalid_status', 409, 'invalid_status'],
    ['channel_not_allowed', 422, 'channel_not_allowed'],
    ['quota_exceeded: organization/week', 409, 'quota_exceeded'],
    ['media_gate_blocked: consent_invalid', 409, 'media_gate_blocked'],
  ])('answers %s the same way for all three', async (rpcError, status, error) => {
    for (const [url, payload] of [[schedule, { socialConnectionIds: CHANNELS, scheduledFor: LATER }], [reschedule, { scheduledFor: LATER }], [unschedule, undefined]] as const) {
      const { response } = await send(url, payload, rpcError)
      expect(response.statusCode, url).toBe(status)
      expect(response.json(), url).toMatchObject({ error })
    }
  })
})
