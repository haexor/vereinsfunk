import { describe, expect, it } from 'vitest'
import { emailCodeError, parseEmailCode } from './emailCode'

describe('parseEmailCode', () => {
  it.each([['123456', '123456'], [' 1234 5678\n', '12345678'], ['1234567890', '1234567890']])('accepts %j', (input, code) => {
    expect(parseEmailCode(input)).toBe(code)
  })

  it.each(['', '12345', '12345678901', '12a456', '123-456'])('rejects %j', (input) => {
    expect(parseEmailCode(input)).toBeNull()
  })
})

describe('emailCodeError', () => {
  it('tells a wrong or used code from too many attempts and an outage', () => {
    expect(emailCodeError({ status: 403, code: 'otp_expired' })).toContain('falsch, abgelaufen oder schon benutzt')
    expect(emailCodeError({ status: 429, code: 'over_request_rate_limit' })).toContain('zu viele Versuche')
    expect(emailCodeError({ status: 0 })).toContain('ließ sich nicht prüfen')
  })
})
