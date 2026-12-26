import { describe, expect, it } from 'vitest'
import { endOfDayIso, localDateKey, startOfDayIso, zonedTimeIso } from './memberDates'

describe('member date helpers', () => {
  it('uses the organization timezone for expiry date inputs', () => {
    expect(localDateKey(new Date('2026-01-01T00:30:00.000Z'), 'America/Los_Angeles')).toBe('2025-12-31')
  })

  it('keeps an expiry valid through the selected local calendar day', () => {
    expect(endOfDayIso('2026-08-09', 'Europe/Berlin')).toBe('2026-08-09T21:59:59.999Z')
  })

  it('starts a day at local midnight', () => {
    expect(startOfDayIso('2026-08-09', 'Europe/Berlin')).toBe('2026-08-08T22:00:00.000Z')
    expect(startOfDayIso('2026-01-09', 'America/Los_Angeles')).toBe('2026-01-09T08:00:00.000Z')
  })

  it('reads a local time in the time zone of the club, also around a clock change', () => {
    expect(zonedTimeIso('2027-01-15T18:00', 'Europe/Berlin')).toBe('2027-01-15T17:00:00.000Z')
    expect(zonedTimeIso('2027-07-15T18:00', 'Europe/Berlin')).toBe('2027-07-15T16:00:00.000Z')
    expect(zonedTimeIso('2027-03-28T01:30', 'Europe/Berlin')).toBe('2027-03-28T00:30:00.000Z')
    expect(zonedTimeIso('2027-03-28T03:30', 'Europe/Berlin')).toBe('2027-03-28T01:30:00.000Z')
  })
})
