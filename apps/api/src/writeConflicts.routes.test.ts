import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import type { RoleProvider } from './auth.js'
import { DEPARTMENT_ID, INVITATION_ID, MEMBERSHIP_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

// Fachliche Konflikte, die erst die Datenbank erkennt, sind eine Antwort an die Person und kein
// Serverfehler. Ein Audit-Eintrag entsteht nur fuer eine Aenderung, die auch stattgefunden hat.

const owner: RoleProvider = { async rolesForScope() { return ['organization_owner'] } }
const PROFILE_ID = '10000000-6000-4000-8000-000000000001'

type WriteError = { code: string; message: string }

function clients(options: { rows: Record<string, unknown>; writeError: WriteError | null; audit: unknown[]; writeFilters?: unknown[][] }): SupabaseClientFactory {
  const from = (table: string) => {
    if (table === 'audit_events') return { insert: async (row: unknown) => { options.audit.push(row); return { error: null } } }
    if (!(table in options.rows)) throw new Error(`unexpected table in test fake: ${table}`)
    const write = () => {
      const builder = chain({ data: null, error: options.writeError })
      const record = (...filter: unknown[]) => { options.writeFilters?.push(filter); return builder }
      return Object.assign(builder, { eq: record, is: record })
    }
    return { ...chain({ data: options.rows[table], error: null }), insert: write, update: write }
  }
  const client = { from, rpc: async () => ({ data: null, error: options.writeError }) } as unknown as SupabaseClient
  return { forUser: () => client, forService: () => client }
}

async function send(options: Parameters<typeof clients>[0], request: { method: 'POST' | 'PATCH'; url: string; payload?: Record<string, unknown> }) {
  const app = await startApp({ roleProvider: owner, supabaseClients: clients(options) })
  return app.inject({ ...request, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
}

const scopeRow = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: null }
const styleProfile = { organizationId: ORGANIZATION_ID, slug: 'klar', name: 'Klar', description: 'Beschreibung', styleRules: { toneTags: ['klar'], catchphrases: [], examples: [] }, avoidRules: [], doRules: [] }
const LIMIT: WriteError = { code: 'P0001', message: 'structure limit reached' }
const DUPLICATE: WriteError = { code: '23505', message: 'duplicate key value violates unique constraint' }
const RESERVED: WriteError = { code: 'P0001', message: 'slug klar is reserved by a platform persona' }
const OTHER: WriteError = { code: '40001', message: 'could not serialize access' }

const writes = {
  department: { rows: { departments: scopeRow }, request: { method: 'PATCH' as const, url: `/v1/departments/${DEPARTMENT_ID}`, payload: { archived: false } } },
  team: { rows: { teams: scopeRow }, request: { method: 'PATCH' as const, url: `/v1/teams/${TEAM_ID}`, payload: { archived: false } } },
  role: { rows: { department_memberships: { ...scopeRow, user_id: USER_ID, role: 'viewer' } }, request: { method: 'PATCH' as const, url: `/v1/memberships/${MEMBERSHIP_ID}?scope=department`, payload: { role: 'editor' } } },
  styleCreate: { rows: { content_style_profiles: null }, request: { method: 'POST' as const, url: '/v1/content-style-profiles', payload: styleProfile } },
  styleChange: { rows: { content_style_profiles: scopeRow }, request: { method: 'PATCH' as const, url: `/v1/content-style-profiles/${PROFILE_ID}`, payload: { slug: 'klar' } } },
}

describe('conflicts reported by the database', () => {
  it.each([
    ['unarchiving a department beyond the limit', writes.department, LIMIT, 'structure_limit_reached'],
    ['unarchiving a team beyond the limit', writes.team, LIMIT, 'structure_limit_reached'],
    ['changing a role the member already has', writes.role, DUPLICATE, 'already_a_member'],
    ['creating a style profile with a used slug', writes.styleCreate, DUPLICATE, 'slug_taken'],
    ['creating a style profile with a reserved slug', writes.styleCreate, RESERVED, 'slug_taken'],
    ['changing a style profile to a used slug', writes.styleChange, DUPLICATE, 'slug_taken'],
    ['changing a style profile to a reserved slug', writes.styleChange, RESERVED, 'slug_taken'],
  ])('answers 409 when %s', async (_name, { rows, request }, writeError, code) => {
    const audit: unknown[] = []
    const response = await send({ rows, writeError, audit }, request)
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: code })
    expect(audit).toEqual([])
  })

  it.each(Object.entries(writes))('does not hide an unrelated database error: %s', async (_name, { rows, request }) => {
    const response = await send({ rows, writeError: OTHER, audit: [] }, request)
    expect(response.statusCode).toBe(500)
  })
})

describe('revoking an invitation that is accepted at the same moment', () => {
  it('answers 404 without an audit entry when the open row is gone', async () => {
    const audit: unknown[] = []
    const writeFilters: unknown[][] = []
    const invitation = { ...scopeRow, email: 'neu@example.test', send_count: 1, accepted_at: null, revoked_at: null }
    const response = await send({ rows: { invitations: invitation }, writeError: null, audit, writeFilters }, { method: 'POST', url: `/v1/invitations/${INVITATION_ID}/revoke` })
    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ error: 'not_found' })
    expect(writeFilters).toEqual(expect.arrayContaining([['accepted_at', null], ['revoked_at', null]]))
    expect(audit).toEqual([])
  })
})
