import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreateDataSubjectRequestRequestSchema } from './compliance.js'

const received = (receivedAt: string) => CreateDataSubjectRequestRequestSchema.safeParse({ kind: 'access', subjectKind: 'member', subjectLabel: 'Max', receivedAt }).success

describe('receivedAt', () => {
  afterEach(() => { vi.useRealTimers() })

  // Kurz nach Mitternacht in Deutschland ist in UTC noch der Vortag.
  it('accepts today of a club whose day has already begun, but no later date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-27T23:30:00Z'))
    expect(received('2026-12-28')).toBe(true)
    expect(received('2026-12-29')).toBe(false)
  })
})
