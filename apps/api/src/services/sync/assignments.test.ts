import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createLocalGroupChooser, createSourcePerson, writeSourceAssignment } from './assignments.js'

const SOURCE = 'source'
const row = (teamId: string | null, sourceId: string | null) => ({ department_id: 'football', team_id: teamId, source_id: sourceId })
const person = { external_id: 'x1', first_name: 'Lena', last_name: 'Beck', birth_year: 2014 }
const resolve = (entity: { teamName?: string | undefined }) => ({ departmentId: 'football', teamId: entity.teamName })
const choose = (teamName: string, rows: ReturnType<typeof row>[]) =>
  createLocalGroupChooser([{ externalId: 'x1', firstName: 'Lena', lastName: 'Beck', teamName } as never], SOURCE, resolve)(person, rows)

describe('createLocalGroupChooser', () => {
  it('compares with the assignment of this source, so a move is noticed', () => {
    expect(choose('D', [row('E', SOURCE), row('D', null)])).toEqual({ departmentId: 'football', teamId: 'E' })
  })

  it('otherwise takes the assignment that already matches the row', () => {
    expect(choose('D', [row('E', null), row('D', null)])).toEqual({ departmentId: 'football', teamId: 'D' })
  })

  it('reports no group for a person without assignments', () => {
    expect(choose('D', [])).toEqual({ departmentId: null, teamId: null })
  })
})

describe('source writes', () => {
  function fake(errorCode?: string) {
    const calls: [string, unknown][] = []
    const service = { rpc: async (name: string, args: unknown) => { calls.push([name, args]); return { error: errorCode ? { code: errorCode } : null } } } as unknown as SupabaseClient
    return { service, calls }
  }
  const params = { organizationId: 'o', personId: 'p', sourceId: SOURCE, departmentId: 'football', teamId: 'D' }

  it('replaces the assignment of this source in one call', async () => {
    const { service, calls } = fake()
    await writeSourceAssignment(service, params)
    expect(calls).toEqual([['set_source_assignment', { target_organization_id: 'o', target_person_id: 'p', target_source_id: SOURCE, target_department_id: 'football', target_team_id: 'D' }]])
  })

  it('creates a person together with its group', async () => {
    const { service, calls } = fake()
    await createSourcePerson(service, { first_name: 'Lena' }, { departmentId: 'football', teamId: null })
    expect(calls).toEqual([['create_source_person', { person: { first_name: 'Lena' }, target_department_id: 'football', target_team_id: null }]])
  })

  it('fails when the database rejects the write', async () => {
    await expect(writeSourceAssignment(fake('23503').service, params)).rejects.toMatchObject({ code: '23503' })
    await expect(createSourcePerson(fake('23503').service, {}, { departmentId: null, teamId: null })).rejects.toMatchObject({ code: '23503' })
  })
})
