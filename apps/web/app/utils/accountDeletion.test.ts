import { AccountDeletionBlockerSchema } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import type { SessionScope } from '../composables/useSession'
import { deletionStep } from './accountDeletion'

const club = { organizationId: 'verein-b', organizationName: 'SV Nordstadt' }
function scopes(organizationRoles: SessionScope['organizationRoles'], departmentRoles: SessionScope['organizationRoles'] = []): SessionScope[] {
  const base = { organizationName: '', organizationTimezone: 'Europe/Berlin' }
  return [
    // Rechte in einem anderen Verein zaehlen nicht.
    { ...base, organizationId: 'verein-a', organizationRoles: ['organization_owner'], departments: [] },
    { ...base, organizationId: 'verein-b', organizationRoles, departments: [
      { id: 'fussball', name: 'Fußball', roles: ['viewer'], teams: [] },
      { id: 'handball', name: 'Handball', roles: departmentRoles, teams: [] },
    ] },
  ]
}

describe('deletionStep', () => {
  it.each(AccountDeletionBlockerSchema.shape.reason.options)('names the next step for %s', (reason) => {
    const isOperator = reason === 'platform_admin'
    const step = deletionStep({ reason, ...(isOperator ? { organizationId: null, organizationName: null } : club) }, scopes(['organization_owner']))

    expect(step.text.includes('SV Nordstadt')).toBe(!isOperator)
    expect(step.link?.to).toMatch(/^\//)
  })

  it.each([
    ['responsible_person', '/einstellungen/impressum'],
    ['editorial_responsible', '/kanaele'],
  ] as const)('opens the page of the right club for %s, but only with the right to change it', (reason, path) => {
    expect(deletionStep({ reason, ...club }, scopes(['organization_admin'])).link?.to).toBe(`${path}?verein=verein-b&bereich=organization`)

    const denied = deletionStep({ reason, ...club }, scopes([]))
    expect(denied.link).toBeUndefined()
    expect(denied.text).toContain('Bitte die Vereinsverwaltung')
  })

  it('leads a department admin to the channels of the department, but not to the imprint', () => {
    const own = scopes([], ['department_admin'])
    const channel = deletionStep({ reason: 'editorial_responsible', ...club }, own)
    expect(channel.link?.to).toBe('/kanaele?verein=verein-b&bereich=department%3Ahandball')
    expect(channel.text).toContain('Kannst du das nicht selbst ändern, bitte die Vereinsverwaltung.')
    expect(deletionStep({ reason: 'responsible_person', ...club }, own).link).toBeUndefined()
  })
})
