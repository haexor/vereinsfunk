import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, denyingRoleProvider, organizationManagerRoleProvider, signAccessToken, startAppWithAssignments } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from './auth.js'

const CONSENT_ID = '15000000-4000-4000-8000-000000000021'
const PERSON_ID = '15000000-3000-4000-8000-000000000021'
const scopeStructured = { purposes: ['social_media'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: false, departmentIds: null }

function consentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: CONSENT_ID, organization_id: ORGANIZATION_ID, directory_person_id: null, pseudonymous_subject_ref: 'externe-person', scope: 'Fotos', origin: 'paper', source_id: null,
    signed_at: '2026-08-01', signer_name: null, signer_role: 'self', guardian_confirmed: false, valid_from: '2026-08-01T00:00:00Z', valid_until: null, revoked_at: null,
    revoked_by: null, revocation_reason: null, superseded_by: null, created_at: '2026-08-01T00:00:00Z', scope_structured: scopeStructured, ...overrides,
  }
}

describe('POST /v1/consent-requests fuer eine Person ohne Abteilung', () => {
  async function request(roleProvider: RoleProvider) {
    const user = { from: () => chain({ data: { organization_id: ORGANIZATION_ID, department_id: null, first_name: 'Max', last_name: 'Muster', is_minor: false }, error: null }) } as unknown as SupabaseClient
    const service = { from: (table: string) => { throw new Error(`nothing may be read or written: ${table}`) } } as unknown as SupabaseClient
    const app = await startAppWithAssignments({ roleProvider, supabaseClients: { forUser: () => user, forService: () => service } }, [])
    return app.inject({
      method: 'POST', url: '/v1/consent-requests', headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
      payload: { organizationId: ORGANIZATION_ID, directoryPersonId: PERSON_ID, recipientEmail: 'max@example.local', recipientRole: 'self', requestedScope: scopeStructured },
    })
  }

  it('answers with a clear rejection instead of failing on the missing department', async () => {
    const response = await request(organizationManagerRoleProvider)
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: 'person_without_department' })
  })

  it('does not reveal it to a caller without consent.manage', async () => {
    expect((await request(denyingRoleProvider)).statusCode).toBe(403)
  })
})

describe('GET /v1/consents/:id/evidence-url fuer eine digitale Einwilligung', () => {
  it('answers 404, because its evidence path names a request and no stored file', async () => {
    const service = {
      storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: new Error('Object not found') }) }) },
      from: () => ({
        select: (columns: string) => chain({
          data: columns === 'evidence_bucket, evidence_path' ? { evidence_bucket: 'raw-media', evidence_path: 'digital-consent-requests/1' } : consentRow({ origin: 'digital' }), error: null,
        }),
      }),
    } as unknown as SupabaseClient
    const app = await startAppWithAssignments({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => ({}) as unknown as SupabaseClient, forService: () => service } })
    const response = await app.inject({ method: 'GET', url: `/v1/consents/${CONSENT_ID}/evidence-url`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ error: 'evidence_not_found' })
  })
})

describe('POST /v1/consents mit Abteilung statt Person', () => {
  async function upload(departmentOrganizationId: string, roleProvider: RoleProvider) {
    const service = {
      from: (table: string) => {
        if (table === 'departments') return chain({ data: { organization_id: departmentOrganizationId, name: 'Fußball' }, error: null })
        if (table === 'consent_records') return { insert: () => chain({ data: consentRow(), error: null }) }
        return { insert: async () => ({ error: null }) }
      },
    } as unknown as SupabaseClient
    // departments liefert einer reinen Mannschaftsrolle unter RLS keine Zeile.
    const user = { from: (table: string) => chain({ data: table === 'departments' ? null : [], error: null }) } as unknown as SupabaseClient
    const app = await startAppWithAssignments({ roleProvider, supabaseClients: { forUser: () => user, forService: () => service } }, [])
    const boundary = '----vereinsfunkConsentScopeBoundary'
    const fields = {
      organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, pseudonymousSubjectRef: 'externe-person', scopeStructured: JSON.stringify(scopeStructured),
      signedAt: '2026-08-01', signerRole: 'self', guardianConfirmed: 'false',
    }
    const body = Object.entries(fields).map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join('')
    return app.inject({
      method: 'POST', url: '/v1/consents', headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: `${body}--${boundary}--\r\n`,
    })
  }

  it('resolves the department even when RLS hides it, and leaves the decision to the permission check', async () => {
    expect((await upload(ORGANIZATION_ID, organizationManagerRoleProvider)).statusCode).toBe(201)
    expect((await upload(ORGANIZATION_ID, denyingRoleProvider)).statusCode).toBe(403)
  })

  it('still rejects a department of another club', async () => {
    expect((await upload('90000000-1000-4000-8000-000000000099', organizationManagerRoleProvider)).statusCode).toBe(404)
  })
})

describe('POST /v1/consents, wenn schon ein Formular hinterlegt ist', () => {
  async function upload(fields: Record<string, string>, policies: unknown[] = []) {
    const updates: { values: Record<string, unknown>; filters: unknown[][] }[] = []
    const audited: Record<string, unknown>[] = []
    const update = (values: Record<string, unknown>) => {
      const filters: unknown[][] = []
      updates.push({ values, filters })
      const query: Record<string, unknown> = {
        select: () => query, then: (resolve: (value: unknown) => unknown) => resolve({ data: [{ id: CONSENT_ID }], error: null }),
        ...Object.fromEntries(['eq', 'is', 'neq', 'or'].map((name) => [name, (...args: unknown[]) => { filters.push([name, ...args]); return query }])),
      }
      return query
    }
    const service = {
      from: (table: string) => {
        if (table === 'consent_records') return { insert: (row: Record<string, unknown>) => chain({ data: consentRow({ id: row.id, directory_person_id: PERSON_ID }), error: null }), update }
        return { insert: async (row: Record<string, unknown>) => { audited.push(row); return { error: null } } }
      },
    } as unknown as SupabaseClient
    const user = { from: (table: string) => chain({ data: table === 'directory_people' ? { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, is_minor: false } : policies, error: null }) } as unknown as SupabaseClient
    const app = await startAppWithAssignments({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => user, forService: () => service } })
    const boundary = '----vereinsfunkConsentReplaceBoundary'
    const all = { organizationId: ORGANIZATION_ID, directoryPersonId: PERSON_ID, scopeStructured: JSON.stringify(scopeStructured), signedAt: '2026-09-01', signerRole: 'self', guardianConfirmed: 'false', ...fields }
    const body = Object.entries(all).map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join('')
    const response = await app.inject({
      method: 'POST', url: '/v1/consents', headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: `${body}--${boundary}--\r\n`,
    })
    return { response, updates, audited }
  }

  // Sonst gaelte ein altes, weiter gefasstes Formular neben dem neuen weiter.
  it('replaces the live paper forms signed earlier, and nothing else', async () => {
    const { response, updates, audited } = await upload({})
    expect(response.statusCode).toBe(201)
    expect(updates).toHaveLength(1)
    const { id } = response.json() as { id: string }
    expect(updates[0]!.values).toEqual({ superseded_by: id })
    expect(updates[0]!.filters).toEqual(expect.arrayContaining([
      ['eq', 'organization_id', ORGANIZATION_ID], ['eq', 'directory_person_id', PERSON_ID], ['eq', 'origin', 'paper'], ['neq', 'id', id],
      ['is', 'superseded_by', null], ['is', 'revoked_at', null], // Strenge Reihenfolge: Zwei gleichzeitig hinterlegte Formulare loesen sich sonst gegenseitig ab.
      ['or', 'signed_at.is.null,signed_at.lt.2026-09-01,and(signed_at.eq.2026-09-01,created_at.lt."2026-08-01T00:00:00Z")'],
    ]))
    expect(audited).toContainEqual(expect.objectContaining({ action: 'consent.registered', metadata: { supersedes: [CONSENT_ID] } }))
  })

  it('keeps them when the new form does not count yet or no longer', async () => {
    expect((await upload({ signedAt: '2020-01-01' }, [{ scope: 'organization', department_id: null, consent_validity_months: 12 }])).updates).toEqual([])
    expect((await upload({ signedAt: '2099-01-01' })).updates).toEqual([])
    expect((await upload({ signerRole: 'guardian', guardianConfirmed: 'false' })).updates).toEqual([])
  })
})

describe('GET /v1/consents', () => {
  it('names the person, because the signer is often a parent or not recorded', async () => {
    const service = { from: (table: string) => chain({ data: table === 'directory_people' ? [{ id: PERSON_ID, first_name: 'Juna', last_name: 'Becker' }] : [consentRow({ directory_person_id: PERSON_ID }), consentRow()], error: null }) } as unknown as SupabaseClient
    const app = await startAppWithAssignments({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => ({}) as unknown as SupabaseClient, forService: () => service } })
    const response = await app.inject({ method: 'GET', url: `/v1/consents?organizationId=${ORGANIZATION_ID}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
    expect((response.json() as { personName: string | null }[]).map((row) => row.personName)).toEqual(['Juna Becker', null])
  })
})
