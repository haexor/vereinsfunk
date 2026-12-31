import { describe, expect, it } from 'vitest'
import { AccountDeletionBlockersSchema } from './index.js'

const blocker = { reason: 'last_owner', organizationId: '10000000-1000-4000-8000-000000000001', organizationName: 'SV Nordstadt', departmentId: null, departmentName: null }

describe('account deletion contracts', () => {
  it('accepts blockers of a club and of the operator role', () => {
    const blockers = [blocker, { reason: 'platform_admin', organizationId: null, organizationName: null, departmentId: null, departmentName: null }]
    expect(AccountDeletionBlockersSchema.parse({ blockers })).toEqual({ blockers })
    expect(AccountDeletionBlockersSchema.parse({ blockers: [] })).toEqual({ blockers: [] })
  })

  it('rejects an unknown reason', () => {
    expect(AccountDeletionBlockersSchema.safeParse({ blockers: [{ ...blocker, reason: 'other' }] }).success).toBe(false)
  })
})
