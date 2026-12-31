import { describe, expect, it } from 'vitest'
import {
  DepartmentPublicSlugSchema,
  OrganizationPublicSlugSchema,
  PlayerboardVeoLinkRequestSchema,
  PublicTeamAddressSchema,
  TeamPublicSlugSchema,
  UpdatePlayerboardPlayerRequestSchema,
  publicTeamPath,
} from './index.js'

describe('UpdatePlayerboardPlayerRequestSchema', () => {
  it('takes squad fields only; person data belongs to the person', () => {
    expect(UpdatePlayerboardPlayerRequestSchema.safeParse({ jerseyNumber: 7, position: 'Tor', active: true }).success).toBe(true)
    for (const field of ['firstName', 'lastName', 'birthYear', 'email']) expect(UpdatePlayerboardPlayerRequestSchema.safeParse({ [field]: null, jerseyNumber: 7 }).success).toBe(false)
    expect(UpdatePlayerboardPlayerRequestSchema.safeParse({}).success).toBe(false)
  })
})

describe('public team address segments', () => {
  const invalid = ['', 'U13', '..', '-u13', 'u13-', 'u--13', 'u 13', 'u/13', 'u.13']

  it.each([
    ['organization', OrganizationPublicSlugSchema, 200],
    ['department', DepartmentPublicSlugSchema, 200],
    ['team', TeamPublicSlugSchema, 80],
  ])('%s segment accepts its maximum length and rejects one more', (_name, schema, max) => {
    expect(schema.safeParse('a'.repeat(max)).success).toBe(true)
    expect(schema.safeParse('a'.repeat(max + 1)).success).toBe(false)
  })

  it.each([
    ['organization', OrganizationPublicSlugSchema],
    ['department', DepartmentPublicSlugSchema],
    ['team', TeamPublicSlugSchema],
  ])('%s segment rejects uppercase, empty, dots and misplaced hyphens', (_name, schema) => {
    for (const value of invalid) expect(schema.safeParse(value).success, value).toBe(false)
    expect(schema.safeParse('sv-musterstadt-2').success).toBe(true)
  })
})

describe('PublicTeamAddressSchema and publicTeamPath', () => {
  const address = { orgSlug: 'sv-musterstadt', departmentSlug: 'handball', teamSlug: 'u13' }

  it('requires all three segments', () => {
    expect(PublicTeamAddressSchema.safeParse(address).success).toBe(true)
    expect(PublicTeamAddressSchema.safeParse({ orgSlug: 'sv-musterstadt', teamSlug: 'u13' }).success).toBe(false)
    expect(PublicTeamAddressSchema.safeParse({ ...address, departmentSlug: undefined }).success).toBe(false)
  })

  it('builds the three-segment page path', () => {
    expect(publicTeamPath(address)).toBe('/mannschaft/sv-musterstadt/handball/u13')
  })
})

describe('PlayerboardVeoLinkRequestSchema', () => {
  const request = { teamId: '57000000-1000-4000-8000-000000000001', veoClubSlug: 'tsv', veoTeamSlug: 'u13' }

  it('accepts the link token of an account with many teams', () => {
    // Das Token traegt alle Mannschaften des Kontos; 100 Mannschaften liegen schon ueber 19.000 Zeichen.
    expect(PlayerboardVeoLinkRequestSchema.safeParse({ ...request, linkToken: 'v1.'.padEnd(100_000, 'a') }).success).toBe(true)
  })

  it('still rejects an empty or oversized link token', () => {
    expect(PlayerboardVeoLinkRequestSchema.safeParse({ ...request, linkToken: '' }).success).toBe(false)
    expect(PlayerboardVeoLinkRequestSchema.safeParse({ ...request, linkToken: 'a'.repeat(262_145) }).success).toBe(false)
  })
})
