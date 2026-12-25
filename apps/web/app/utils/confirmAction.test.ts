import { describe, expect, it } from 'vitest'
import { confirmAction, confirmWithReason, pendingConfirm } from './confirmAction'

describe('confirmAction', () => {
  it.each([true, false])('resolves with the choice and closes: %s', async (choice) => {
    const answer = confirmAction({ title: 'Löschen?', action: 'Löschen' })
    expect(pendingConfirm.value).toMatchObject({ title: 'Löschen?', action: 'Löschen' })
    pendingConfirm.value!.settle(choice)
    await expect(answer).resolves.toBe(choice)
    expect(pendingConfirm.value).toBeNull()
  })

  it('declines an open question when the next one is asked', async () => {
    const first = confirmAction({ title: 'Erste', action: 'Löschen' })
    const second = confirmAction({ title: 'Zweite', action: 'Löschen' })
    await expect(first).resolves.toBe(false)
    expect(pendingConfirm.value).toMatchObject({ title: 'Zweite' })
    pendingConfirm.value!.settle(true)
    await expect(second).resolves.toBe(true)
  })
})

describe('confirmWithReason', () => {
  const request = { title: 'Widerrufen?', action: 'Widerrufen', reason: { label: 'Grund', maxLength: 500 } }

  it.each([
    ['a reason', '  Umzug ', { reason: 'Umzug' }],
    ['a blank reason', '   ', { reason: undefined }],
    ['no reason', undefined, { reason: undefined }],
  ])('returns %s on confirmation', async (_name, reason, expected) => {
    const answer = confirmWithReason(request)
    expect(pendingConfirm.value).toMatchObject({ reason: { label: 'Grund' } })
    pendingConfirm.value!.settle(true, reason)
    await expect(answer).resolves.toEqual(expected)
  })

  it('returns null when cancelled, even with a reason typed in', async () => {
    const answer = confirmWithReason(request)
    pendingConfirm.value!.settle(false, 'Umzug')
    await expect(answer).resolves.toBeNull()
  })
})
