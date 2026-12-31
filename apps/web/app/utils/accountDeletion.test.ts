import { AccountDeletionBlockerSchema } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { deletionBlockerLinks, deletionBlockerText } from './accountDeletion'

describe('deletionBlockerText', () => {
  it.each(AccountDeletionBlockerSchema.shape.reason.options)('names the next step for %s', (reason) => {
    const isOperator = reason === 'platform_admin'
    const text = deletionBlockerText({ reason, organizationId: null, organizationName: isOperator ? null : 'SV Nordstadt' })

    expect(text.includes('SV Nordstadt')).toBe(!isOperator)
    expect(deletionBlockerLinks[reason].to).toMatch(/^\//)
  })
})
