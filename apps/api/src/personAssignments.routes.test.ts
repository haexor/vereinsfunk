import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from './auth.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'

const PERSON_ID = '17000000-3000-4000-8000-000000000001'
const ASSIGNMENT_ID = '17000000-3000-4000-8000-000000000002'
const OTHER_TEAM = '17000000-1200-4000-8000-000000000003'
/** Trainer genau einer Mannschaft. */
const coach: RoleProvider = { async rolesForScope(_auth, scope) { return scope.teamId === TEAM_ID ? ['team_manager'] : [] } }

async function send(input: { method: 'POST' | 'DELETE'; teamId?: string; visible?: boolean; insertError?: string; found?: boolean; sourced?: boolean; dated?: boolean }) {
  const writes: [string, string, unknown?][] = []
  const audit: Record<string, unknown>[] = []
  const teamId = input.teamId ?? TEAM_ID
  const assignment = { id: ASSIGNMENT_ID, department_id: DEPARTMENT_ID, team_id: teamId }
  const service = {
    from: (table: string) => {
      if (table === 'teams') return chain({ data: { organization_id: ORGANIZATION_ID, department_id: DEPARTMENT_ID, name: 'U13' }, error: null })
      if (table === 'audit_events') return { insert: async (row: Record<string, unknown>) => { audit.push(row); return { error: null } } }
      return {
        select: () => chain({ data: input.found === false ? null : assignment, error: null }),
        insert: (row: unknown) => { writes.push([table, 'insert', row]); return chain({ data: input.insertError ? null : assignment, error: input.insertError ? { code: input.insertError } : null }) },
        update: (row: unknown) => { writes.push([table, 'update', row]); return chain({ data: null, error: null }) },
        delete: () => { writes.push([table, 'delete']); return chain({ data: null, error: null }) },
      }
    },
  } as unknown as SupabaseClient
  const user = { from: () => chain({ data: input.visible === false ? null : { organization_id: ORGANIZATION_ID, source_id: input.sourced ? ASSIGNMENT_ID : null, source_updated_at: input.dated ? '2026-01-01T00:00:00Z' : null }, error: null }) } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: coach, supabaseClients: { forUser: () => user, forService: () => service } })
  const base = `/v1/directory-people/${PERSON_ID}/assignments`
  const response = await app.inject({
    method: input.method, url: input.method === 'POST' ? base : `${base}/${ASSIGNMENT_ID}`,
    headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
    ...(input.method === 'POST' ? { payload: { departmentId: DEPARTMENT_ID, teamId } } : {}),
  })
  return { statusCode: response.statusCode, body: response.body ? response.json() : null, writes, audit }
}

describe('POST /v1/directory-people/:id/assignments', () => {
  it('assigns a visible person to the own team and audits it', async () => {
    const result = await send({ method: 'POST' })
    expect(result.statusCode).toBe(201)
    expect(result.body).toEqual({ id: ASSIGNMENT_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID })
    expect(result.writes).toEqual([['directory_person_assignments', 'insert', { organization_id: ORGANIZATION_ID, person_id: PERSON_ID, department_id: DEPARTMENT_ID, team_id: TEAM_ID }]])
    expect(result.audit).toMatchObject([{ action: 'directory_person.assigned', entity_id: PERSON_ID }])
  })

  it.each([
    ['another team', { teamId: OTHER_TEAM }, 403],
    ['a person the caller cannot see', { visible: false }, 404],
  ])('refuses %s without writing', async (_case, input, status) => {
    const result = await send({ method: 'POST', ...input })
    expect(result.statusCode).toBe(status)
    expect(result.writes).toEqual([])
  })

  it('reports an assignment that exists already', async () => {
    const result = await send({ method: 'POST', insertError: '23505' })
    expect([result.statusCode, result.body.error]).toEqual([409, 'assignment_exists'])
  })
})

describe('DELETE /v1/directory-people/:id/assignments/:assignmentId', () => {
  it('removes the assignment and audits it', async () => {
    const result = await send({ method: 'DELETE' })
    expect(result.statusCode).toBe(204)
    expect(result.writes).toEqual([['directory_person_assignments', 'delete']])
    expect(result.audit).toMatchObject([{ action: 'directory_person.unassigned' }])
  })

  it('marks the person as corrected when an assignment of a sourced person is removed, so the sync does not bring it back', async () => {
    const result = await send({ method: 'DELETE', sourced: true, dated: true })
    expect(result.writes).toEqual([['directory_people', 'update', { source_updated_at: expect.any(String) }], ['directory_person_assignments', 'delete']])
  })

  it('does not mark a person of an undated source, which would freeze it', async () => {
    const result = await send({ method: 'DELETE', sourced: true })
    expect(result.writes).toEqual([['directory_person_assignments', 'delete']])
  })

  it.each([
    ['the assignment of another team', { teamId: OTHER_TEAM }, 403],
    ['an unknown assignment', { found: false }, 404],
    ['a person the caller cannot see', { visible: false }, 404],
  ])('refuses %s without writing', async (_case, input, status) => {
    const result = await send({ method: 'DELETE', ...input })
    expect(result.statusCode).toBe(status)
    expect(result.writes).toEqual([])
  })
})
