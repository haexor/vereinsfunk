import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { PermissionScope, RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

const POST_VERSION_ID = 'b7000000-3000-4000-8000-000000000001'
const POST_ID = 'b7000000-2000-4000-8000-000000000001'

// Wer nur eine Mannschaftsrolle hat, besitzt post.submit ausschliesslich auf der Mannschaft. Ohne
// teamId im geprueften Scope antwortete die Route fuer eigene Beitraege mit 403.
describe('POST /v1/post-versions/:id/request-approval -- permission scope', () => {
  it.each([
    ['team post', TEAM_ID, { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID }],
    ['department post', null, { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID }],
  ])('checks post.submit on the scope of the %s', async (_name, teamId, expectedScope) => {
    const scopes: PermissionScope[] = []
    const roleProvider: RoleProvider = { async rolesForScope(_auth, scope) { scopes.push(scope); return [] } }
    const user = {
      from: (table: string) => chain({
        data: table === 'post_versions'
          ? { id: POST_VERSION_ID, post_id: POST_ID, created_by_user_id: USER_ID, safety_flags: [] }
          : { id: POST_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: teamId, status: 'draft_ready' },
        error: null,
      }),
    } as unknown as SupabaseClient
    const app = await startApp({ roleProvider, supabaseClients: { forUser: () => user, forService: () => user } })
    const response = await app.inject({
      method: 'POST', url: `/v1/post-versions/${POST_VERSION_ID}/request-approval`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
    })
    expect(response.statusCode).toBe(403)
    expect(scopes).toEqual([expectedScope])
  })
})
