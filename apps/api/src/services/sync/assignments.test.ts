import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createLocalGroupChooser, writeSourceAssignment } from './assignments.js'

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

describe('writeSourceAssignment', () => {
  function fake(errorCode?: string) {
    const filters: [string, unknown][] = []
    const inserted: unknown[] = []
    const builder = { eq: (column: string, value: unknown) => { filters.push([column, value]); return builder }, then: (done: (value: unknown) => unknown) => done({ error: null }) }
    const service = { from: () => ({ delete: () => builder, insert: async (value: unknown) => { inserted.push(value); return { error: errorCode ? { code: errorCode } : null } } }) } as unknown as SupabaseClient
    return { service, filters, inserted }
  }
  const params = { organizationId: 'o', personId: 'p', sourceId: SOURCE, departmentId: 'football', teamId: 'D' }

  it('removes only the assignment of this source before adding the new one', async () => {
    const { service, filters, inserted } = fake()
    await writeSourceAssignment(service, params)
    expect(filters).toEqual([['person_id', 'p'], ['source_id', SOURCE]])
    expect(inserted).toEqual([{ organization_id: 'o', person_id: 'p', department_id: 'football', team_id: 'D', source_id: SOURCE }])
  })

  it('leaves an identical assignment set by hand alone', async () => {
    await expect(writeSourceAssignment(fake('23505').service, params)).resolves.toBeUndefined()
  })

  it('fails on any other error', async () => {
    await expect(writeSourceAssignment(fake('23503').service, params)).rejects.toMatchObject({ code: '23503' })
  })
})
