import { describe, expect, it } from 'vitest'
import { ApiRequestError } from './apiClient'
import { scheduleErrorMessage, timeChoices } from './postSchedule'

describe('timeChoices', () => {
  const choices = (now: string) => timeChoices(new Date(now), 'Europe/Berlin').map(({ label, scheduledFor }) => [label, scheduledFor])

  it('offers tomorrow evening and the next weekend in the time zone of the club', () => {
    // Mittwoch, 23:30 in Berlin.
    expect(choices('2027-03-10T22:30:00Z')).toEqual([
      ['Morgen, 17:30', '2027-03-11T16:30:00.000Z'],
      ['Sa., 13. März, 10:00', '2027-03-13T09:00:00.000Z'],
    ])
  })

  it('never offers the same day twice', () => {
    expect(choices('2027-03-12T12:00:00Z')[1]).toEqual(['Sa., 20. März, 10:00', '2027-03-20T09:00:00.000Z'])
    expect(choices('2027-03-13T12:00:00Z')[1]).toEqual(['Sa., 20. März, 10:00', '2027-03-20T09:00:00.000Z'])
  })

  it('knows that the clocks change', () => {
    expect(choices('2027-03-27T12:00:00Z')[0]).toEqual(['Morgen, 17:30', '2027-03-28T15:30:00.000Z'])
  })
})

describe('scheduleErrorMessage', () => {
  const message = (statusCode: number, code: string) => scheduleErrorMessage(new ApiRequestError(code, statusCode))

  it('says what helps', () => {
    expect(message(422, 'time_in_past')).toContain('Vergangenheit')
    expect(message(409, 'quota_exceeded')).toContain('Grenze')
    expect(message(409, 'content_quota_exceeded')).toContain('Grenze')
    expect(message(422, 'channel_not_allowed')).toContain('Kanal')
    expect(message(409, 'media_gate_blocked')).toContain('Bild')
    expect(message(503, 'publishing_disabled')).toContain('abgeschaltet')
    expect(message(409, 'invalid_status')).toContain('Stand')
    expect(scheduleErrorMessage(new Error('offline'))).toContain('erneut')
  })
})
