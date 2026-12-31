import type { Grant } from '@vereinsfunk/authorization'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { SupabaseClientFactory } from './app.js'
import type { RoleProvider } from './auth.js'
import { membersWithApprovePermission } from './services/approvalRouting.js'
import {
  DEPARTMENT_ID, MEMBERSHIP_ID, ORGANIZATION_ID, TEAM_ID,
  USER_ID, organizationManagerRoleProvider, serviceClientCapturingAudit, signAccessToken, startApp,
} from './testSupport.js'

// specs/008: einzelne Rechte dazugeben oder abziehen, und was Trainer ohne Mitgliederverwaltung duerfen.
const PLAYER_ID = '10000000-0000-4000-8000-000000000099'
const roles = (grants: Grant[]): RoleProvider => ({ rolesForScope: async () => grants })

function membershipClients(rpcError: string | null, audits: Record<string, unknown>[] = [], calls: unknown[] = [], expiresAt: string | null = null): SupabaseClientFactory {
  const row = { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, user_id: PLAYER_ID, role: 'player', added_permissions: [], removed_permissions: [], expires_at: expiresAt }
  return {
    forUser: () => ({
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }),
      rpc: async (name: string, args: unknown) => {
        calls.push({ name, args })
        return rpcError
          ? { data: null, error: { message: rpcError } }
          : { data: { membershipId: MEMBERSHIP_ID, userId: PLAYER_ID, added: ['training.manage'], removed: [], previousAdded: [], previousRemoved: [] }, error: null }
      },
    }) as unknown as SupabaseClient,
    forService: () => serviceClientCapturingAudit(audits),
  }
}

async function patch(grants: Grant[], payload: unknown, clients = membershipClients(null)) {
  const app = await startApp({ roleProvider: roles(grants), supabaseClients: clients })
  return app.inject({
    method: 'PATCH',
    url: `/v1/memberships/team/${MEMBERSHIP_ID}/permissions`,
    headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
    payload: payload as Record<string, unknown>,
  })
}

const teamAdmin: Grant = { role: 'team_manager', added: ['member.invite', 'member.remove'], removed: [] }
const change = (added: string[], removed: string[] = []) => ({ added, removed, expected: { added: [], removed: [] } })

describe('PATCH /v1/memberships/:scope/:membershipId/permissions', () => {
  it('changes the adjustments and records them', async () => {
    const audits: Record<string, unknown>[] = []
    const response = await patch([teamAdmin], change(['training.manage']), membershipClients(null, audits))
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ membershipId: MEMBERSHIP_ID, added: ['training.manage'], removed: [] })
    expect(audits[0]).toMatchObject({ action: 'membership.permissions_changed', entity_type: 'team_memberships', metadata: { added: ['training.manage'] } })
  })

  it('refuses a permission the actor lacks without calling the database', async () => {
    const calls: unknown[] = []
    const response = await patch([teamAdmin], change(['post.approve']), membershipClients(null, [], calls))
    expect(response.statusCode).toBe(403)
    expect(calls).toEqual([])
  })

  it('refuses to change an expired assignment', async () => {
    const calls: unknown[] = []
    const response = await patch([teamAdmin], change(['training.manage']), membershipClients(null, [], calls, '2020-01-01T00:00:00+00:00'))
    expect(response.statusCode).toBe(403)
    expect(calls).toEqual([])
  })

  it('rejects an unknown permission as invalid', async () => {
    expect((await patch([teamAdmin], change(['nonsense.permission']))).statusCode).toBe(400)
  })

  it('refuses a coach who is not an admin', async () => {
    expect((await patch(['team_manager'], change(['training.manage']))).statusCode).toBe(403)
  })

  it.each([['conflict', 409], ['invalid_adjustment', 400], ['insufficient_permission', 403], ['not_found', 404]])('maps the database answer %s to %i', async (message, status) => {
    expect((await patch([teamAdmin], change(['training.manage']), membershipClients(message))).statusCode).toBe(status)
  })
})

describe('invitations with player.invite', () => {
  async function invite(role: string) {
    const clients: SupabaseClientFactory = {
      // Bis zur Antwort der Datenbank kommt nur, wer die Rechtepruefung besteht.
      forUser: () => ({ rpc: async () => ({ data: true, error: null }) }) as unknown as SupabaseClient,
      forService: () => ({
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'Erste' }, error: null }) }) }) }),
      }) as unknown as SupabaseClient,
    }
    const app = await startApp({ roleProvider: roles(['team_manager']), supabaseClients: clients })
    return app.inject({
      method: 'POST',
      url: '/v1/invitations',
      headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
      payload: { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID, email: 'kind@example.org', role },
    })
  }

  it('lets a coach invite a player', async () => {
    // Der Fake meldet "Adresse ist schon Mitglied": so weit kommt nur, wer die Rechtepruefung besteht.
    const response = await invite('player')
    expect(response.statusCode).toBe(409)
  })

  it('does not let a coach invite anyone else', async () => {
    expect((await invite('contributor')).statusCode).toBe(403)
  })
})

describe('module frame', () => {
  it('blocks an added permission while its module is off', async () => {
    const app = await startApp({
      roleProvider: roles([{ role: 'player', added: ['training.manage'], removed: [] }]),
      moduleStatusProvider: { modulesForScope: async () => ({ enabled: [], blockedBy: {} }) },
      supabaseClients: {
        forUser: () => ({}) as unknown as SupabaseClient,
        forService: () => ({
          from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: TEAM_ID, organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID }, error: null }) }) }) }),
        }) as unknown as SupabaseClient,
      },
    })
    const response = await app.inject({
      method: 'GET',
      url: `/v1/playerboard/teams/${TEAM_ID}/players`,
      headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
    })
    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({ error: 'module_disabled' })
  })

  it('leaves the member routes to admins regardless of modules', async () => {
    const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: membershipClients(null), moduleStatusProvider: { modulesForScope: async () => ({ enabled: [], blockedBy: {} }) } })
    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/memberships/team/${MEMBERSHIP_ID}/permissions`,
      headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
      payload: change(['training.manage']),
    })
    expect(response.statusCode).toBe(200)
  })
})

describe('membersWithApprovePermission', () => {
  it('counts additions and removals', async () => {
    const rows = [
      { user_id: 'by-role', role: 'approver', added_permissions: [], removed_permissions: [] },
      { user_id: 'by-addition', role: 'viewer', added_permissions: ['post.approve'], removed_permissions: [] },
      { user_id: 'removed', role: 'approver', added_permissions: [], removed_permissions: ['post.approve'] },
    ]
    const query = { eq: () => query, or: () => query, order: () => query, range: async () => ({ data: rows, error: null }) }
    const client = { from: () => ({ select: () => query }) } as unknown as SupabaseClient
    expect((await membersWithApprovePermission(client, ORGANIZATION_ID, 'organization', null, null)).sort()).toEqual(['by-addition', 'by-role'])
  })
})

describe('GET /v1/memberships/:scope/:membershipId/permissions', () => {
  function clients(row: Record<string, unknown> | null, others: { id: string }[] = [], filters: string[] = []): SupabaseClientFactory {
    const full = row && { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID, user_id: PLAYER_ID, role: 'player', added_permissions: [], removed_permissions: [], ...row }
    return {
      forUser: () => ({
        from: (table: string) => ({
          select: (columns: string) => {
            if (table === 'profiles') return { eq: () => ({ maybeSingle: async () => ({ data: { display_name: 'Sam Koch' }, error: null }) }) }
            if (columns === 'id') return { eq: () => ({ eq: () => ({ neq: (column: string, value: string) => ({ or: async (filter: string) => {
              filters.push(`${column}!=${value}`, filter.split('.gt.')[0]!)
              return { data: others, error: null }
            } }) }) }) }
            return { eq: () => ({ maybeSingle: async () => ({ data: full, error: null }) }) }
          },
        }),
      }) as unknown as SupabaseClient,
      forService: () => serviceClientCapturingAudit([]),
    }
  }
  async function get(grants: Grant[], row: Record<string, unknown> | null = {}, enabled: ('playerboard' | 'matchspace' | 'social_media')[] = ['playerboard', 'matchspace', 'social_media'], others?: { id: string }[], filters?: string[]) {
    const app = await startApp({ roleProvider: roles(grants), supabaseClients: clients(row, others, filters), moduleStatusProvider: { modulesForScope: async () => ({ enabled, blockedBy: {} }) } })
    return app.inject({ method: 'GET', url: `/v1/memberships/team/${MEMBERSHIP_ID}/permissions`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  }
  const lockOf = (body: { permissions: { permission: string; lockedBecause: string | null }[] }, permission: string) =>
    body.permissions.find((entry) => entry.permission === permission)?.lockedBecause

  it('says what is on, what comes from the template and what the admin may switch', async () => {
    const body = (await get([teamAdmin])).json()
    expect(body).toMatchObject({ displayName: 'Sam Koch', role: 'player', otherAssignments: false, admin: { on: false, lockedBecause: null } })
    expect(body.permissions).toContainEqual({ permission: 'training.view', module: 'playerboard', inTemplate: true, on: true, lockedBecause: null })
    expect(lockOf(body, 'post.approve')).toBe('not_held')
  })

  it('offers only what has an effect at this level, never billing or the admin pair', async () => {
    const listed = (await get([teamAdmin])).json().permissions.map((entry: { permission: string }) => entry.permission)
    for (const permission of ['billing.manage', 'member.invite', 'member.remove', 'organization.manage', 'department.manage', 'integration.manage', 'social_account.manage']) expect(listed).not.toContain(permission)
  })

  it('reports further assignments, leaving out the shown and the expired ones', async () => {
    const filters: string[] = []
    const enabled = ['playerboard' as const]
    expect((await get([teamAdmin], {}, enabled, [], filters)).json().otherAssignments).toBe(false)
    expect(filters).toEqual([`id!=${MEMBERSHIP_ID}`, 'expires_at.is.null,expires_at'])
    expect((await get([teamAdmin], {}, enabled, [{ id: PLAYER_ID }])).json().otherAssignments).toBe(true)
  })

  it('keeps a right listed that is already set although it has no effect at this level', async () => {
    const body = (await get([teamAdmin], { added_permissions: ['social_account.manage'] })).json()
    expect(body.permissions.map((entry: { permission: string }) => entry.permission)).toContain('social_account.manage')
  })

  it('locks the permissions of a module that is off', async () => {
    const body = (await get([teamAdmin], {}, [])).json()
    expect(lockOf(body, 'training.view')).toBe('module_off')
    expect(lockOf(body, 'directory.read')).toBeNull()
  })

  it('locks everything on the owner and on an assignment with rights the actor lacks', async () => {
    expect((await get([teamAdmin], { role: 'organization_owner' })).json().admin.lockedBecause).toBe('owner')
    const body = (await get([teamAdmin], { added_permissions: ['post.approve'] })).json()
    expect(body.admin.lockedBecause).toBe('foreign_rights')
    expect(lockOf(body, 'training.view')).toBe('foreign_rights')
  })

  it('locks everything on an expired assignment', async () => {
    const body = (await get([teamAdmin], { expires_at: '2020-01-01T00:00:00+00:00' })).json()
    expect(body.admin.lockedBecause).toBe('expired')
    expect(lockOf(body, 'training.view')).toBe('expired')
    expect((await get([teamAdmin], { expires_at: '2999-01-01T00:00:00+00:00' })).json().admin.lockedBecause).toBeNull()
  })

  it('refuses a coach who is not an admin and hides what does not exist', async () => {
    expect((await get(['team_manager'])).statusCode).toBe(403)
    expect((await get([teamAdmin], null)).statusCode).toBe(404)
  })
})
