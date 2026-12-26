import { describe, expect, it } from 'vitest'
import { withoutSearchTerm } from './requestLog.js'

describe('withoutSearchTerm', () => {
  it('keeps the address but not what someone searched for', () => {
    expect(withoutSearchTerm('/v1/organizations/1/people?q=Juna%20Becker&filter=all')).toBe('/v1/organizations/1/people?q=[REDACTED]&filter=all')
    expect(withoutSearchTerm('/v1/organizations/1/people?filter=all&q=Juna')).toBe('/v1/organizations/1/people?filter=all&q=[REDACTED]')
    expect(withoutSearchTerm('/v1/organizations/1/people?%71=Juna&filter=all&%71=Becker')).toBe('/v1/organizations/1/people?%71=[REDACTED]&filter=all&%71=[REDACTED]')
    expect(withoutSearchTerm('/v1/posts?view=open')).toBe('/v1/posts?view=open')
  })
})
