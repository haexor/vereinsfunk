import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emailCodeError, forgetPendingCode, parseEmailCode, readPendingCode, rememberPendingCode, voidPendingCodes, wasJustSent } from './emailCode'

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

describe('wasJustSent', () => {
  it('knows the limit per address, but not the general one', () => {
    expect(wasJustSent({ status: 429, message: 'For security purposes, you can only request this after 42 seconds.' })).toBe(true)
    expect(wasJustSent({ status: 429, message: 'email rate limit exceeded' })).toBe(false)
    expect(wasJustSent({ status: 500, message: '' })).toBe(false)
    expect(wasJustSent(null)).toBe(false)
  })
})

function storage() {
  const stored = new Map<string, string>()
  return {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value) },
    removeItem: (key: string) => { stored.delete(key) },
  }
}

describe('pending code', () => {
  const pending = { page: 'anmelden', email: 'lena@example.local', sentAt: 1_000_000 } as const
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', storage())
    vi.stubGlobal('localStorage', storage())
    vi.useFakeTimers({ now: pending.sentAt })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('survives a reload on the same page until the code expires', () => {
    rememberPendingCode(pending)
    expect(readPendingCode('anmelden')).toEqual(pending)
    expect(readPendingCode('registrieren')).toBeNull()
    vi.setSystemTime(pending.sentAt + 60 * 60 * 1000)
    expect(readPendingCode('anmelden')).toBeNull()
  })

  it('is gone once it is forgotten', () => {
    rememberPendingCode(pending)
    forgetPendingCode()
    expect(readPendingCode('anmelden')).toBeNull()
  })

  it('is void in every tab after a sign-out, but a later one counts', () => {
    vi.setSystemTime(pending.sentAt + 1000)
    voidPendingCodes()
    rememberPendingCode(pending) // der andere Tab hat seinen eigenen sessionStorage
    expect(readPendingCode('anmelden')).toBeNull()
    const later = { ...pending, sentAt: pending.sentAt + 2000 }
    rememberPendingCode(later)
    expect(readPendingCode('anmelden')).toEqual(later)
  })

  it('starts over when the storage is broken or blocked', () => {
    sessionStorage.setItem('vf:pending-code', '{')
    expect(readPendingCode('anmelden')).toBeNull()
    vi.stubGlobal('sessionStorage', undefined)
    expect(() => { rememberPendingCode(pending); forgetPendingCode() }).not.toThrow()
    expect(readPendingCode('anmelden')).toBeNull()
  })
})
