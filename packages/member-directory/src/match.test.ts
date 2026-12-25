import { planSync } from '@vereinsfunk/integrations'
import { describe, expect, it } from 'vitest'
import { createPeopleMatchStrategy, type DirectoryPersonLocal } from './match.js'
import { PersonExternalSchema } from './person.js'

const DEPARTMENT_FUSSBALL = '11111111-1111-4111-8111-111111111111'
const TEAM_A = '22222222-2222-4222-8222-222222222222'

function resolver() {
  return {
    resolveDepartmentId: (name: string) => (name === 'Fußball' ? DEPARTMENT_FUSSBALL : undefined),
    resolveTeamId: (departmentId: string, name: string) => (departmentId === DEPARTMENT_FUSSBALL && name === 'Team A' ? TEAM_A : undefined),
  }
}

function localPerson(overrides: Partial<DirectoryPersonLocal> = {}): DirectoryPersonLocal {
  return {
    id: 'local-1',
    externalId: 'ext-1',
    sourceId: 'source-1',
    firstName: 'Anna',
    lastName: 'Beck',
    birthYear: 2010,
    email: null,
    departmentId: DEPARTMENT_FUSSBALL,
    teamId: null,
    status: 'active',
    sourceUpdatedAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  }
}

describe('createPeopleMatchStrategy with planSync', () => {
  it.each([null, new Date('2026-06-01T00:00:00Z')])('protects a stored correction from an undated import (stored timestamp: %s)', (sourceUpdatedAt) => {
    const plan = planSync({
      existing: [localPerson({ sourceUpdatedAt })],
      incoming: [PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Meyer', birthYear: 2011 })],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.updated).toHaveLength(sourceUpdatedAt === null ? 1 : 0)
    expect(plan.skipped).toEqual(sourceUpdatedAt === null ? [] : [expect.objectContaining({ reason: 'local_newer' })])
    expect(plan.created).toEqual([])
    expect(plan.retired).toEqual([])
  })

  it('resolves a known department name and detects a changed field', () => {
    const external = PersonExternalSchema.parse({
      externalId: 'ext-1', firstName: 'Anna', lastName: 'Meyer', departmentName: 'Fußball',
      sourceUpdatedAt: '2026-02-01T00:00:00Z',
    })
    const plan = planSync({
      existing: [localPerson()],
      incoming: [external],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.updated).toHaveLength(1)
    expect(plan.updated[0]?.changedFields).toContain('lastName')
  })

  it('detects a changed email, normalized, but leaves it alone when the source has no email column', () => {
    const withEmail = PersonExternalSchema.parse({
      externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', departmentName: 'Fußball', email: ' Anna.Beck@Example.com ',
      sourceUpdatedAt: '2026-02-01T00:00:00Z',
    })
    expect(withEmail.email).toBe('anna.beck@example.com')
    const changed = planSync({
      existing: [localPerson()],
      incoming: [withEmail],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(changed.aborted).toBe(false)
    if (changed.aborted) return
    expect(changed.updated[0]?.changedFields).toEqual(['email'])

    const withoutEmail = PersonExternalSchema.parse({
      externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', departmentName: 'Fußball', sourceUpdatedAt: '2026-02-01T00:00:00Z',
    })
    const unchanged = planSync({
      existing: [localPerson({ email: 'anna@example.com' })],
      incoming: [withoutEmail],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(unchanged.aborted).toBe(false)
    if (unchanged.aborted) return
    expect(unchanged.updated).toHaveLength(0)
  })

  it('rejects an invalid email in an import row', () => {
    expect(PersonExternalSchema.safeParse({ firstName: 'Anna', lastName: 'Beck', email: 'keine-adresse' }).success).toBe(false)
  })

  it('resolves a known team once the department is also known', () => {
    const external = PersonExternalSchema.parse({
      externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', departmentName: 'Fußball', teamName: 'Team A',
      sourceUpdatedAt: '2026-02-01T00:00:00Z',
    })
    const plan = planSync({
      existing: [localPerson()],
      incoming: [external],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.updated).toHaveLength(1)
    expect(plan.updated[0]?.changedFields).toContain('teamId')
  })

  it('resolves a team without a department name inside the default department of the source', () => {
    const strategy = createPeopleMatchStrategy({ ...resolver(), defaultDepartmentId: DEPARTMENT_FUSSBALL })
    const external = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', teamName: 'Team A' })
    expect(strategy.unknownStructureRefs?.(external)).toEqual([])
    expect(strategy.fieldsOf(external)).toMatchObject({ departmentId: DEPARTMENT_FUSSBALL, teamId: TEAM_A })
  })

  it('makes no statement about the department when a row names neither department nor team', () => {
    const strategy = createPeopleMatchStrategy({ ...resolver(), defaultDepartmentId: DEPARTMENT_FUSSBALL })
    const external = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck' })
    expect(strategy.fieldsOf(external)).toMatchObject({ departmentId: undefined, teamId: undefined })
  })

  it('does not fall back to the default department when the row names a different one', () => {
    const strategy = createPeopleMatchStrategy({ ...resolver(), defaultDepartmentId: DEPARTMENT_FUSSBALL })
    const external = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', departmentName: 'Tischtennis', teamName: 'Team A' })
    expect(strategy.unknownStructureRefs?.(external)).toEqual(['Tischtennis', 'Team A'])
  })

  it('turns an unresolvable department name into an unknown_structure conflict, never a new department', () => {
    const external = PersonExternalSchema.parse({ externalId: 'ext-2', firstName: 'Tom', lastName: 'Neu', departmentName: 'Tischtennis' })
    const plan = planSync({
      existing: [],
      incoming: [external],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.conflicts).toHaveLength(1)
    expect(plan.conflicts[0]?.kind).toBe('unknown_structure')
    expect(plan.created).toHaveLength(0)
  })

  it('retires a local person missing from the incoming feed without deleting it', () => {
    const plan = planSync({
      existing: [localPerson()],
      incoming: [],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 100 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.retired).toHaveLength(1)
    expect(plan.retired[0]?.id).toBe('local-1')
  })

  it('never retires a manually managed person (sourceId null), even when absent from the feed', () => {
    // Regression: eine von Hand angelegte Person stand nie "in" irgendeiner Quelle -- ein davon
    // unabhaengiger Import, der sie nicht erwaehnt, darf sie nicht als "left" markieren. Sie bleibt
    // trotzdem in existing, weil sie als unscharfer Abgleichskandidat gegen Duplikate wichtig ist.
    const manuallyManaged = localPerson({ id: 'local-manual', externalId: null, sourceId: null })
    const plan = planSync({
      existing: [manuallyManaged],
      incoming: [],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 100 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.retired).toHaveLength(0)
  })

  it('a source that carries no birth year column leaves the local birth year alone', () => {
    // Sonst leert der erste Import ohne Geburtsjahrspalte jedes gepflegte Geburtsjahr -- und mit
    // ihm die Grundlage der Minderjaehrigkeitspruefung. Ein fehlendes Feld ist kein Unterschied.
    const external = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck' })
    const plan = planSync({
      existing: [localPerson({ birthYear: 2010, departmentId: DEPARTMENT_FUSSBALL, status: 'inactive' })],
      incoming: [external],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.updated).toHaveLength(0)
    expect(plan.skipped[0]?.reason).toBe('unchanged')
  })

  it('a local correction newer than the source wins -- the incoming change is skipped', () => {
    const external = PersonExternalSchema.parse({
      externalId: 'ext-1', firstName: 'Anna', lastName: 'Falschgeschrieben', sourceUpdatedAt: '2020-01-01T00:00:00Z',
    })
    const plan = planSync({
      existing: [localPerson({ updatedAt: new Date('2026-06-01T00:00:00Z'), sourceUpdatedAt: null })],
      incoming: [external],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.updated).toHaveLength(0)
    expect(plan.skipped).toHaveLength(1)
    expect(plan.skipped[0]?.reason).toBe('local_newer')
  })
})

describe('createPeopleMatchStrategy.identityOf', () => {
  it('prefers the external id when present', () => {
    const entity = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck' })
    expect(createPeopleMatchStrategy(resolver()).identityOf(entity)).toEqual({ externalId: 'ext-1' })
  })

  it('falls back to a fuzzy key of name and birth year when there is no external id', () => {
    const entity = PersonExternalSchema.parse({ firstName: 'Anna', lastName: 'Beck', birthYear: 2010 })
    expect(createPeopleMatchStrategy(resolver()).identityOf(entity)).toEqual({ fuzzy: ['anna', 'beck', '2010'] })
  })
})

describe('createPeopleMatchStrategy retirement', () => {
  it('does not count an already left person as lost again, so the loss threshold only sees active members', () => {
    const present = PersonExternalSchema.parse({ externalId: 'ext-1', firstName: 'Anna', lastName: 'Beck', birthYear: 2010 })
    const plan = planSync({
      existing: [localPerson(), localPerson({ id: 'local-2', externalId: 'ext-2', firstName: 'Ben', status: 'left' })],
      incoming: [present],
      match: createPeopleMatchStrategy(resolver()),
      policy: { lossThresholdPercent: 30 },
    })
    expect(plan.aborted).toBe(false)
    if (plan.aborted) return
    expect(plan.retired).toHaveLength(0)
  })
})
