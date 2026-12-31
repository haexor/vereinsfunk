import { AccountDeletionBlockerSchema } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { deletionStep } from './accountDeletion'

const reasons = AccountDeletionBlockerSchema.shape.reason.options
const club = { organizationId: 'verein-b', organizationName: 'SV Nordstadt' }

describe('deletionStep', () => {
  it.each(reasons)('names the next step for %s', (reason) => {
    const isOperator = reason === 'platform_admin'
    const step = deletionStep({ reason, ...(isOperator ? { organizationId: null, organizationName: null } : club) }, () => true)

    expect(step.text.includes('SV Nordstadt')).toBe(!isOperator)
    expect(step.link?.to).toMatch(/^\//)
  })

  it.each([
    ['responsible_person', 'organization.manage', '/einstellungen/impressum'],
    ['editorial_responsible', 'social_account.manage', '/kanaele'],
  ] as const)('opens the page of the right club for %s, but only with the right to change it', (reason, permission, path) => {
    const allowed = deletionStep({ reason, ...club }, (asked, organizationId) => asked === permission && organizationId === 'verein-b')
    expect(allowed.link?.to).toBe(`${path}?verein=verein-b&bereich=organization`)

    const denied = deletionStep({ reason, ...club }, () => false)
    expect(denied.link).toBeUndefined()
    expect(denied.text).toContain('Bitte die Vereinsverwaltung')
  })
})
