import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, denyingRoleProvider, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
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
    const app = await startApp({ roleProvider, supabaseClients: { forUser: () => user, forService: () => service } })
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
    const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => ({}) as unknown as SupabaseClient, forService: () => service } })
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
    const app = await startApp({ roleProvider, supabaseClients: { forUser: () => user, forService: () => service } })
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
