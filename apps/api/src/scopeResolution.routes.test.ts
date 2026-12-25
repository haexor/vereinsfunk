import type { SupabaseClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import type { PermissionScope, RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'

// Wer nur eine Mannschaftsrolle hat, sieht per RLS weder die Zeile seiner Mannschaft noch die der
// Abteilung. Die Aufloesung des Scopes darf daran nicht scheitern -- entscheiden muss danach die
// Berechtigungspruefung auf dem aufgeloesten Scope, ohne etwas ueber ihn zu verraten.

const CONNECTION_ID = '10000000-8000-4000-8000-000000000099'
const DEPARTMENT_SCOPE = { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID }
const TEAM_SCOPE = { ...DEPARTMENT_SCOPE, teamId: TEAM_ID }

function clients(userTables: Record<string, unknown> = {}): SupabaseClientFactory {
  const user = {
    rpc: async () => ({ data: { id: '10000000-9100-4000-8000-000000000001' }, error: null }),
    from: (table: string) => {
      if (table in userTables) return userTables[table]
      if (table === 'departments' || table === 'teams') return chain({ data: null, error: null })
      throw new Error(`unexpected user table in test fake: ${table}`)
    },
  } as unknown as SupabaseClient
  const service = {
    from: (table: string) => {
      if (table === 'departments') return chain({ data: { organization_id: ORGANIZATION_ID, name: 'Geheime Abteilung' }, error: null })
      if (table === 'teams') return chain({ data: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'Geheime Mannschaft' }, error: null })
      if (table === 'organizations') return chain({ data: { name: 'SV Test' }, error: null })
      if (table === 'audit_events') return { insert: async () => ({ error: null }) }
      throw new Error(`unexpected service table in test fake: ${table}`)
    },
  } as unknown as SupabaseClient
  return { forUser: () => user, forService: () => service }
}

const team = { scope: 'team', scopeId: TEAM_ID }
const teamIds = { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID }
const teamQuery = new URLSearchParams(teamIds).toString()
const styleDraft = { ...teamIds, name: 'Stil', description: 'Beschreibung', styleRules: { toneTags: ['klar'], catchphrases: [], examples: [] }, avoidRules: [], doRules: [], sampleInput: 'Sieg am Samstag' }
const imageStylePreset = {
  ...teamIds, name: 'Rahmen', frameType: 'none', frameStyle: null, frameColor: null, frameWidthPx: null, frameCornerRadiusPx: null, frameBrandAssetId: null,
  logoEnabled: false, logoBrandAssetId: null, logoPosition: 'bottom_right', logoSizePercent: null, logoMarginPercent: null, filter: 'original',
}

type Case = [name: string, request: { method: 'GET' | 'POST' | 'PUT'; url: string; payload?: Record<string, unknown> }, scope: PermissionScope]
const cases: Case[] = [
  ['channel quota', { method: 'POST', url: '/v1/channel-quotas', payload: { ...team, period: 'week', maxPublications: 3 } }, TEAM_SCOPE],
  ['policy setting', { method: 'PUT', url: '/v1/policy-settings', payload: { ...team, flag: 'invite_allowed', value: true } }, TEAM_SCOPE],
  ['policy rules', { method: 'PUT', url: '/v1/policy-rules', payload: { ...team, patch: { reviewRequired: true } } }, TEAM_SCOPE],
  ['policy reviewer', { method: 'POST', url: '/v1/policy-reviewers', payload: { ...team, ref: { kind: 'user', userId: USER_ID } } }, TEAM_SCOPE],
  ['review trust', { method: 'PUT', url: '/v1/member-review-trust', payload: { ...team, userId: USER_ID, submitAllowed: true, reviewRequirement: 'inherit', reason: null, expiresAt: null } }, TEAM_SCOPE],
  ['storage limit', { method: 'PUT', url: `/v1/organizations/${ORGANIZATION_ID}/storage-limits`, payload: { ...team, storageBytes: 1000 } }, TEAM_SCOPE],
  ['membership', { method: 'POST', url: '/v1/memberships', payload: { ...team, userId: USER_ID, role: 'viewer' } }, TEAM_SCOPE],
  ['invitation list', { method: 'GET', url: `/v1/organizations/${ORGANIZATION_ID}/invitations?departmentId=${DEPARTMENT_ID}&teamId=${TEAM_ID}` }, TEAM_SCOPE],
  ['invitation', { method: 'POST', url: '/v1/invitations', payload: { ...teamIds, email: 'neu@example.test', role: 'viewer' } }, TEAM_SCOPE],
  ['image style preset', { method: 'POST', url: '/v1/image-style-presets', payload: imageStylePreset }, TEAM_SCOPE],
  ['text platforms', { method: 'GET', url: `/v1/text-generation-platforms?${teamQuery}` }, TEAM_SCOPE],
  ['style preview', { method: 'POST', url: '/v1/content-style-profiles/preview', payload: styleDraft }, TEAM_SCOPE],
  ['style prompt preview', { method: 'POST', url: '/v1/content-style-profiles/prompt-preview', payload: styleDraft }, TEAM_SCOPE],
  ['analytics', { method: 'GET', url: `/v1/analytics/summary?${teamQuery}&from=2026-01-01&to=2026-01-31` }, TEAM_SCOPE],
  ['signature block', { method: 'POST', url: '/v1/content-signature-blocks', payload: { ...DEPARTMENT_SCOPE, name: 'Gruss', body: 'Euer Verein' } }, DEPARTMENT_SCOPE],
  ['integration source', { method: 'POST', url: `/v1/organizations/${ORGANIZATION_ID}/integration-sources`, payload: { transport: 'file', providerKey: 'csv', displayName: 'Datei', enabledDomains: ['people'], departmentId: DEPARTMENT_ID } }, DEPARTMENT_SCOPE],
]

function recordingRoleProvider(scopes: PermissionScope[]): RoleProvider {
  return { async rolesForScope(_auth, scope) { scopes.push(scope); return [] } }
}

describe('scope resolution for members without a visible team or department row', () => {
  it.each(cases)('checks the permission on the resolved scope: %s', async (_name, request, expectedScope) => {
    const scopes: PermissionScope[] = []
    const app = await startApp({ roleProvider: recordingRoleProvider(scopes), supabaseClients: clients() })
    const response = await app.inject({ ...request, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    expect(response.json()).toMatchObject({ error: 'forbidden' })
    expect(response.statusCode).toBe(403)
    expect(response.body).not.toContain('Geheime')
    expect(scopes).toEqual([expectedScope])
  })

  it.each(['filter', 'filter-previews'])('checks the permission on the resolved scope: image workshop %s', async (route) => {
    const scopes: PermissionScope[] = []
    const app = await startApp({ roleProvider: recordingRoleProvider(scopes), supabaseClients: clients() })
    const field = (name: string, value: string) => `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
    const response = await app.inject({
      method: 'POST', url: `/v1/image-style-workshop/${route}`,
      headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}`, 'content-type': 'multipart/form-data; boundary=b' },
      payload: Buffer.concat([
        Buffer.from(`${field('organizationId', ORGANIZATION_ID)}${field('departmentId', DEPARTMENT_ID)}${route === 'filter' ? field('filter', 'original') : ''}--b\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
        await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).png().toBuffer(),
        Buffer.from('\r\n--b--\r\n'),
      ]),
    })
    expect(response.statusCode).toBe(403)
    expect(scopes).toEqual([DEPARTMENT_SCOPE])
  })

  it.each([
    ['policy-settings', { ...team, flag: 'invite_allowed', value: true }, 'Geheime Mannschaft'],
    ['policy-rules', { ...team, patch: { reviewRequired: true } }, 'Geheime Mannschaft'],
    ['policy-rules', { scope: 'department', scopeId: DEPARTMENT_ID, patch: { reviewRequired: true } }, 'Geheime Abteilung'],
  ])('answers a saved change of %s with the name of the scope', async (route, payload, name) => {
    const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: clients({ policy_settings: chain({ data: [], error: null }) }) })
    const response = await app.inject({ method: 'PUT', url: `/v1/${route}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, payload })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ scope: payload.scope, name })
  })

  it('grants a channel to a department the owner cannot see but whose channel they manage', async () => {
    const inserted: Record<string, unknown>[] = []
    const app = await startApp({
      roleProvider: organizationManagerRoleProvider,
      supabaseClients: clients({
        social_connections: chain({ data: { organization_id: ORGANIZATION_ID, owner_scope: 'organization', owner_department_id: null }, error: null }),
        channel_scopes: { insert: (row: Record<string, unknown>) => { inserted.push(row); return chain({ data: { id: '10000000-9000-4000-8000-000000000001', ...row }, error: null }) } },
      }),
    })
    const response = await app.inject({
      method: 'POST', url: `/v1/channels/${CONNECTION_ID}/scopes`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` }, payload: team,
    })
    expect(response.statusCode).toBe(201)
    expect(inserted).toEqual([expect.objectContaining({ scope: 'team', department_id: DEPARTMENT_ID, team_id: TEAM_ID })])
  })
})
